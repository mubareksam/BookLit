'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  ArrowUpRight,
  BarChart3,
  BookOpen,
  ChevronRight,
  Compass,
  Grid2x2,
  Home,
  LayoutGrid,
  ListTodo,
  NotebookPen,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Settings,
  ShieldCheck,
  Trophy,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { ActiveNavView, useBooklit } from '@/context/BooklitContext';
import { BooklitLogo } from '@/components/BooklitLogo';
import { AuthLandingScreen } from '@/components/AuthLandingScreen';
import { GuestGate } from '@/components/GuestGate';
import { isGuestUserId } from '@/lib/guest';
import { ThemeToggle } from '@/components/ThemeToggle';
import { InstallAppButton } from '@/components/InstallAppButton';
import { DashboardView } from '@/components/views/DashboardView';
import { LibraryView } from '@/components/views/LibraryView';
import { SocialView } from '@/components/views/SocialView';
import { SessionRunnerModal } from '@/components/SessionRunnerModal';
import { AddBookModal } from '@/components/AddBookModal';
import { BookDetailDrawer } from '@/components/BookDetailDrawer';
import { ReaderProfileDrawer } from '@/components/ReaderProfileDrawer';
import { InstallPwaAndNotificationBanners } from '@/components/InstallPwaBanner';
import { WakingDesk } from '@/components/WakingDesk';
import { useDialog } from '@/lib/useDialog';

interface NavItem {
  id: ActiveNavView;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  hint: string;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Today', shortLabel: 'Today', icon: Home, hint: 'The page you are on' },
  {
    id: 'library',
    label: 'Library',
    shortLabel: 'Library',
    icon: BookOpen,
    hint: 'Every book on the shelf',
  },
  { id: 'tbr', label: 'TBR Queue', shortLabel: 'TBR', icon: ListTodo, hint: 'What comes next' },
  { id: 'notes', label: 'Notes', shortLabel: 'Notes', icon: NotebookPen, hint: 'Margins & stickies' },
  {
    id: 'social',
    label: 'Feed & Readers',
    shortLabel: 'Feed',
    icon: Users,
    hint: 'Readers you tether',
  },
  {
    id: 'challenges',
    label: 'Arena',
    shortLabel: 'Arena',
    icon: Trophy,
    hint: 'Challenges and duels',
  },
  {
    id: 'sessions',
    label: 'Sessions & Honesty',
    shortLabel: 'Sessions',
    icon: ShieldCheck,
    hint: 'The verified record',
  },
  { id: 'stats', label: 'Analytics', shortLabel: 'Analytics', icon: BarChart3, hint: 'Volume and pace' },
  {
    id: 'recommendations',
    label: 'Discover & Recaps',
    shortLabel: 'Discover',
    icon: Compass,
    hint: 'Next reads and recaps',
  },
  {
    id: 'live_watch',
    label: 'Live Rooms',
    shortLabel: 'Live',
    icon: Radio,
    hint: 'Read together',
  },
  {
    id: 'settings',
    label: 'Profile & Settings',
    shortLabel: 'You',
    icon: Settings,
    hint: 'Account, look, privacy',
  },
];

const NUMBER = new Map(NAV_ITEMS.map((item, index) => [item.id, String(index + 1).padStart(2, '0')]));

/** The four rooms the bar always offers; everything else lives in Contents. */
const PRIMARY: ActiveNavView[] = ['dashboard', 'library', 'social', 'challenges', 'stats'];

const CONTENT_GROUPS: Array<{ title: string; ids: ActiveNavView[] }> = [
  { title: 'Read', ids: ['dashboard', 'library', 'tbr', 'notes'] },
  { title: 'Readers', ids: ['social'] },
  { title: 'Compete', ids: ['challenges', 'sessions'] },
  { title: 'Insights', ids: ['stats', 'recommendations', 'live_watch'] },
  { title: 'You', ids: ['settings'] },
];

const ViewFallback = () => (
  <div className="space-y-3 pt-2" aria-busy="true" aria-label="Loading view">
    <div className="skeleton h-7 w-44" />
    <div className="skeleton h-40 w-full" />
    <div className="skeleton h-28 w-full" />
  </div>
);

const ChallengesView = dynamic(
  () => import('@/components/views/ChallengesView').then((m) => m.ChallengesView),
  { ssr: false, loading: ViewFallback }
);
const TbrView = dynamic(() => import('@/components/views/TbrView').then((m) => m.TbrView), {
  ssr: false,
  loading: ViewFallback,
});
const NotesView = dynamic(() => import('@/components/views/NotesView').then((m) => m.NotesView), {
  ssr: false,
  loading: ViewFallback,
});
const SessionsAndVerificationView = dynamic(
  () =>
    import('@/components/views/SessionsAndVerificationView').then(
      (m) => m.SessionsAndVerificationView
    ),
  { ssr: false, loading: ViewFallback }
);
const StatsView = dynamic(() => import('@/components/views/StatsView').then((m) => m.StatsView), {
  ssr: false,
  loading: ViewFallback,
});
const RecommendationsAndRecapView = dynamic(
  () =>
    import('@/components/views/RecommendationsAndRecapView').then(
      (m) => m.RecommendationsAndRecapView
    ),
  { ssr: false, loading: ViewFallback }
);
const LiveWatchView = dynamic(
  () => import('@/components/views/LiveWatchView').then((m) => m.LiveWatchView),
  { ssr: false, loading: ViewFallback }
);
const SettingsAndPrivacyView = dynamic(
  () => import('@/components/views/SettingsAndPrivacyView').then((m) => m.SettingsAndPrivacyView),
  { ssr: false, loading: ViewFallback }
);

const BOTTOM_TABS: Array<{ id: ActiveNavView | 'contents'; label: string; icon: NavItem['icon'] }> = [
  { id: 'dashboard', label: 'Today', icon: Home },
  { id: 'library', label: 'Shelf', icon: BookOpen },
  { id: 'social', label: 'Readers', icon: Users },
  { id: 'contents', label: 'Contents', icon: LayoutGrid },
];

function metaFor(id: ActiveNavView): NavItem {
  return NAV_ITEMS.find((item) => item.id === id) ?? NAV_ITEMS[0];
}

export function BooklitShell() {
  const {
    ready,
    user,
    activeView,
    setActiveView,
    isOnline,
    pendingSyncCount,
    triggerManualSync,
    activeDraft,
    openSessionFlow,
    setAddBookModalOpen,
    interactionProfile,
    notify,
    isGuest,
    promptForAccount,
    accountPromptReason,
    dismissAccountPrompt,
    signupRequested,
    dismissSignupRequest,
  } = useBooklit();

  const [contentsOpen, setContentsOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const contentsRef = useDialog(contentsOpen, () => setContentsOpen(false));

  // The server-rendered hero exists for the first byte (and crawlers).
  useEffect(() => {
    document.getElementById('booklit-ssr-hero')?.remove();
  }, []);

  const isPwa = interactionProfile === 'pwa';
  const activeMeta = useMemo(() => metaFor(activeView), [activeView]);

  const go = useCallback(
    (view: ActiveNavView) => {
      setActiveView(view);
      setContentsOpen(false);
    },
    [setActiveView]
  );

  if (!ready) {
    return <WakingDesk onRetry={() => window.location.reload()} />;
  }

  if (!user) {
    return <AuthLandingScreen />;
  }

  if (isGuest && (accountPromptReason || signupRequested)) {
    return (
      <AuthLandingScreen
        onDismiss={() => {
          dismissAccountPrompt();
          dismissSignupRequest();
        }}
      />
    );
  }

  const GUEST_LOCKED: ActiveNavView[] = ['social', 'challenges', 'live_watch'];
  const guestLocked = isGuestUserId(user.id) && GUEST_LOCKED.includes(activeView);

  const contentsActive = !PRIMARY.includes(activeView) || contentsOpen;

  return (
    <div className="min-h-[100dvh] w-full max-w-full overflow-x-clip flex flex-col bg-[color:var(--paper)] text-[color:var(--ink)]">
      {/* THE BAR: one line across the top, like the head of a ledger page */}
      <header className="sticky top-0 z-40 bg-[color:var(--paper)] border-b border-[color:var(--rule)]">
        <div className="max-w-[1440px] mx-auto w-full px-4 sm:px-6 lg:px-10">
          <div className="h-[58px] lg:h-[66px] flex items-center gap-4">
            <button
              type="button"
              onClick={() => go('dashboard')}
              aria-label="Booklit reading ledger, home"
              className="flex items-center gap-2.5 shrink-0"
            >
              <BooklitLogo size="sm" showWordmark={false} />
              <span className="font-display font-semibold text-[18px] tracking-[-0.02em] leading-none">
                Booklit
              </span>
            </button>

            <span className="hidden lg:block h-6 w-px bg-[color:var(--rule-strong)]" aria-hidden="true" />

            <nav className="hidden lg:flex items-stretch h-[66px]" aria-label="Sections">
              {PRIMARY.map((id) => {
                const item = metaFor(id);
                const active = activeView === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => go(id)}
                    aria-current={active ? 'page' : undefined}
                    className={`relative px-3.5 text-[12px] transition-colors border-b-2 border-transparent -mb-px ${
                      active
                        ? 'text-[color:var(--ink)] font-semibold'
                        : 'text-[color:var(--ink-soft)] hover:text-[color:var(--ink)]'
                    }`}
                  >
                    {item.label}
                    {active && (
                      <span
                        className="absolute left-2 right-2 -bottom-px h-[2px] bg-[color:var(--accent)] ink-under"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="ml-auto flex items-center gap-1.5 sm:gap-2 shrink-0">
              {!isOnline && (
                <span className="chip !border-signal-warn/40 !text-signal-warn">
                  <WifiOff className="w-3 h-3" aria-hidden="true" />
                  <span className="hidden sm:inline">Offline</span>
                  <span>({pendingSyncCount})</span>
                </span>
              )}
              {isOnline && pendingSyncCount > 0 && (
                <button
                  type="button"
                  onClick={async () => {
                    setSyncing(true);
                    try {
                      await triggerManualSync();
                      notify('Everything is synced', 'success');
                    } catch {
                      notify('Sync failed — your changes are still saved on the device.', 'error');
                    } finally {
                      setSyncing(false);
                    }
                  }}
                  className="chip !cursor-pointer !border-[color:var(--accent)] !text-[color:var(--accent)]"
                >
                  <RefreshCw className={`w-3 h-3 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
                  Sync
                </button>
              )}

              <button
                type="button"
                onClick={() => setContentsOpen(true)}
                aria-expanded={contentsOpen}
                data-active={contentsActive}
                className={`btn-ghost !py-2 !px-2.5${
                  contentsActive ? ' !border-[color:var(--accent)] !text-[color:var(--accent)]' : ''
                }`}
              >
                <Grid2x2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden xl:inline">Contents</span>
                <span className="sr-only xl:hidden">Contents</span>
              </button>

              <button
                type="button"
                onClick={() => openSessionFlow()}
                className="btn-ink !py-2 !px-3 sm:!px-4 !text-[11.5px]"
              >
                <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                <span className="hidden sm:inline">{activeDraft ? 'Resume' : 'Start session'}</span>
                <span className="sm:hidden">{activeDraft ? 'Resume' : 'Read'}</span>
              </button>

              <button
                type="button"
                onClick={() => go('settings')}
                className="hidden sm:grid place-items-center w-9 h-9 ml-1 rounded-[4px] border border-[color:var(--rule-strong)] bg-[color:var(--sheet)] hover:bg-[color:var(--sheet-2)] font-mono text-[11px] font-semibold text-[color:var(--accent)]"
              >
                {user.display_name.slice(0, 1).toUpperCase()}
                {user.display_name.split(' ')[1]?.slice(0, 1).toUpperCase() ?? ''}
                <span className="sr-only">{user.display_name} — profile and settings</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* THE PAGE */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 pt-6 lg:pt-9 pb-28 lg:pb-14 min-w-0">
        <InstallPwaAndNotificationBanners />

        {isGuest && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border border-[color:var(--accent)]/30 bg-[color:var(--accent-soft)]/50 px-4 py-2.5 rounded-[4px]">
            <p className="text-[11.5px] text-[color:var(--ink-soft)] min-w-0">
              <span className="font-semibold text-[color:var(--ink)]">This shelf is local.</span>{' '}
              Make an account and every book, note and session moves with it.
            </p>
            <button
              type="button"
              onClick={() => promptForAccount('Give your shelf a home.')}
              className="btn-ghost !py-1.5 !px-2.5 !text-[11px] shrink-0"
            >
              Save my shelf
              <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>
        )}

        <div key={activeView} className="leaf-in relative">
          {activeView === 'dashboard' && <DashboardView />}
          {activeView === 'social' && (guestLocked ? <GuestGate scope="social" /> : <SocialView />)}
          {activeView === 'challenges' &&
            (guestLocked ? <GuestGate scope="challenges" /> : <ChallengesView />)}
          {activeView === 'library' && <LibraryView />}
          {activeView === 'tbr' && <TbrView />}
          {activeView === 'notes' && <NotesView />}
          {(activeView === 'sessions' || activeView === 'verification') && (
            <SessionsAndVerificationView />
          )}
          {activeView === 'stats' && <StatsView />}
          {activeView === 'recommendations' && <RecommendationsAndRecapView />}
          {activeView === 'live_watch' &&
            (guestLocked ? <GuestGate scope="live_watch" /> : <LiveWatchView />)}
          {activeView === 'settings' && <SettingsAndPrivacyView />}
        </div>

        <footer className="mt-12 pt-4 border-t border-[color:var(--rule)] flex flex-wrap items-center justify-between gap-2 font-mono text-[9px] uppercase tracking-[0.14em] text-[color:var(--ink-mute)]">
          <span>Booklit · a ledger of honest reading</span>
          <span className="flex items-center gap-3">
            <span className="flex items-center gap-1.5">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isOnline ? 'bg-[color:var(--accent)]' : 'bg-signal-warn'
                }`}
                aria-hidden="true"
              />
              {isOnline ? 'Online' : 'Offline'}
            </span>
            <span className="tabular-nums">{NUMBER.get(activeView)}</span>
          </span>
        </footer>
      </main>

      {/* CONTENTS: the book's table of contents, opened over the page */}
      {contentsOpen && (
        <div
          className="fixed inset-0 z-50 dialog-backdrop flex items-stretch lg:items-center justify-center lg:p-8"
          onClick={() => setContentsOpen(false)}
        >
          <div
            ref={contentsRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="contents-title"
            onClick={(event) => event.stopPropagation()}
            className="w-full max-w-4xl bg-[color:var(--paper)] lg:rounded-[8px] border-0 lg:border border-[color:var(--rule-strong)] shadow-paper-lift max-h-[100dvh] lg:max-h-[86dvh] overflow-y-auto page-turn-open"
          >
            <div className="sticky top-0 z-10 bg-[color:var(--paper)] border-b border-[color:var(--rule-strong)] px-5 lg:px-8 py-4 flex items-center justify-between gap-4">
              <div>
                <div className="font-mono text-[9px] uppercase tracking-[0.2em] text-[color:var(--ink-mute)]">
                  Booklit / index
                </div>
                <h2
                  id="contents-title"
                  className="font-display text-[24px] font-semibold tracking-[-0.02em] leading-none mt-1"
                >
                  Contents
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setContentsOpen(false)}
                aria-label="Close contents"
                className="btn-quiet !p-2"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="px-5 lg:px-8 py-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-6">
              {CONTENT_GROUPS.map((group) => (
                <div key={group.title} className="min-w-0">
                  <div className="ledger-head !mb-2">
                    <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-[color:var(--ink-mute)]">
                      {group.title}
                    </span>
                  </div>
                  <ul>
                    {group.ids.map((id) => {
                      const item = metaFor(id);
                      const Icon = item.icon;
                      const active = activeView === id;
                      return (
                        <li key={id}>
                          <button
                            type="button"
                            onClick={() => go(id)}
                            className="group w-full flex items-start gap-2.5 py-2 border-b border-dotted border-[color:var(--rule)] text-left"
                          >
                            <span
                              className={`font-mono text-[9.5px] mt-[3px] shrink-0 ${
                                active ? 'text-[color:var(--accent)]' : 'text-[color:var(--ink-mute)]'
                              }`}
                            >
                              {NUMBER.get(id)}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span
                                className={`flex items-center gap-1.5 text-[13px] ${
                                  active ? 'font-semibold text-[color:var(--accent)]' : ''
                                }`}
                              >
                                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                {item.label}
                              </span>
                              <span className="block text-[10.5px] text-[color:var(--ink-mute)] truncate">
                                {item.hint}
                              </span>
                            </span>
                            <ChevronRight
                              className="w-3.5 h-3.5 mt-1 text-[color:var(--rule-strong)] group-hover:text-[color:var(--ink-soft)] shrink-0"
                              aria-hidden="true"
                            />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>

            <div className="px-5 lg:px-8 py-4 border-t border-[color:var(--rule-strong)] flex flex-wrap items-center gap-x-5 gap-y-3">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-[color:var(--ink-mute)]">
                  Look
                </span>
                <ThemeToggle />
              </div>
              <InstallAppButton variant="row" />
              <button
                type="button"
                onClick={() => {
                  setContentsOpen(false);
                  setAddBookModalOpen(true);
                }}
                className="btn-quiet !text-[11px] ml-auto"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Add a book
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom bar: four doors, everything else behind Contents */}
      <nav
        aria-label="Sections"
        className={`${
          isPwa ? 'fixed' : 'fixed lg:hidden'
        } bottom-0 inset-x-0 z-40 pb-[env(safe-area-inset-bottom)] bg-[color:var(--sheet)] border-t border-[color:var(--rule-strong)]`}
      >
        <div className="max-w-md mx-auto grid grid-cols-4">
          {BOTTOM_TABS.map((tab) => {
            const Icon = tab.icon;
            const active =
              tab.id === 'contents' ? contentsOpen : activeView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (tab.id === 'contents') setContentsOpen(true);
                  else go(tab.id);
                }}
                aria-current={active ? 'page' : undefined}
                data-active={active}
                className={`tab-index flex flex-col items-center gap-0.5 py-2 text-[10px] ${
                  active ? 'text-[color:var(--accent)] font-semibold' : 'text-[color:var(--ink-mute)]'
                }`}
              >
                <Icon className="w-[18px] h-[18px]" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <SessionRunnerModal />
      <AddBookModal />
      <BookDetailDrawer />
      <ReaderProfileDrawer />
    </div>
  );
}
