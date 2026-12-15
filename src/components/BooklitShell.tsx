'use client';

import React, { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  BarChart3,
  BookOpen,
  ChevronRight,
  Compass,
  Home,
  Layers,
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

interface NavItem {
  id: ActiveNavView;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  hint: string;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Today', shortLabel: 'Today', icon: Home, hint: 'Goals & next action' },
  {
    id: 'social',
    label: 'Feed & Readers',
    shortLabel: 'Feed',
    icon: Users,
    hint: 'Verified activity & tethers',
  },
  {
    id: 'challenges',
    label: 'Arena',
    shortLabel: 'Arena',
    icon: Trophy,
    hint: 'Challenges, duels, sparks',
  },
  { id: 'library', label: 'Library', shortLabel: 'Library', icon: BookOpen, hint: 'Your books' },
  { id: 'tbr', label: 'TBR Queue', shortLabel: 'TBR', icon: ListTodo, hint: 'Up next' },
  {
    id: 'notes',
    label: 'Notes',
    shortLabel: 'Notes',
    icon: NotebookPen,
    hint: 'Stickies & notes',
  },
  {
    id: 'sessions',
    label: 'Sessions & Honesty',
    shortLabel: 'Verify',
    icon: ShieldCheck,
    hint: 'Verified history',
  },
  { id: 'stats', label: 'Analytics', shortLabel: 'Stats', icon: BarChart3, hint: 'Trends' },
  {
    id: 'recommendations',
    label: 'Discover & Recaps',
    shortLabel: 'Discover',
    icon: Compass,
    hint: 'Next reads',
  },
  { id: 'live_watch', label: 'Live Rooms', shortLabel: 'Live', icon: Radio, hint: 'Read together' },
  {
    id: 'settings',
    label: 'Profile & Settings',
    shortLabel: 'Profile',
    icon: Settings,
    hint: 'Bio, theme, privacy',
  },
];

/**
 * Secondary screens are code-split: opening the app no longer downloads the
 * charts, arena and settings bundles. Each is fetched the first time it is used.
 */
const ViewFallback = () => (
  <div className="space-y-3 pt-2" aria-busy="true" aria-label="Loading view">
    <div className="h-7 w-40 rounded-lg bg-[color:var(--surface-2)] animate-pulse" />
    <div className="h-28 rounded-2xl bg-[color:var(--surface-2)] animate-pulse" />
    <div className="h-28 rounded-2xl bg-[color:var(--surface)] animate-pulse" />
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

/** Bottom navigation: exactly four thumb-reachable tabs. */
const BOTTOM_TABS: Array<{ id: ActiveNavView | 'more'; label: string; icon: NavItem['icon'] }> = [
  { id: 'dashboard', label: 'Today', icon: Home },
  { id: 'social', label: 'Feed', icon: Users },
  { id: 'library', label: 'Library', icon: BookOpen },
  { id: 'more', label: 'More', icon: Layers },
];

/** Grouped overflow so similar destinations stack instead of sprawling. */
const MORE_GROUPS: Array<{ title: string; ids: ActiveNavView[] }> = [
  { title: 'Compete', ids: ['challenges'] },
  { title: 'Reading', ids: ['tbr', 'notes', 'sessions'] },
  { title: 'Insights', ids: ['stats', 'recommendations', 'live_watch'] },
  { title: 'Account', ids: ['settings'] },
];

const SIDEBAR_GROUPS: Array<{ title: string; ids: ActiveNavView[] }> = [
  { title: 'Social', ids: ['social'] },
  { title: 'Read', ids: ['dashboard', 'library', 'tbr', 'notes'] },
  { title: 'Compete', ids: ['challenges', 'sessions'] },
  { title: 'Insights', ids: ['stats', 'recommendations', 'live_watch'] },
  { title: 'Account', ids: ['settings'] },
];

function navMeta(id: ActiveNavView): NavItem {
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
  } = useBooklit();

  const [moreOpen, setMoreOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);

  // The server-rendered hero exists for the first byte (and for crawlers). Once
  // the app knows who is looking, it steps aside so nobody reads two landings.
  useEffect(() => {
    document.getElementById('booklit-ssr-hero')?.remove();
  }, []);

  const isPwa = interactionProfile === 'pwa';
  const activeMeta = useMemo(() => navMeta(activeView), [activeView]);

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMoreOpen(false);
    };
    window.addEventListener('keydown', onKey);
    // Without this the page behind the sheet scrolls under the finger, which
    // is exactly how a sheet starts to look broken.
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [moreOpen]);

  if (!ready) {
    return <WakingDesk onRetry={() => window.location.reload()} />;
  }

  // The front door is only for people with no shelf at all. A guest has a real
  // local shelf, so they enter — and the account door comes to them, in place,
  // whenever a social feature needs a name.
  if (!user) {
    return <AuthLandingScreen />;
  }

  if (isGuest && accountPromptReason) {
    return <AuthLandingScreen onDismiss={dismissAccountPrompt} />;
  }

  const GUEST_LOCKED: ActiveNavView[] = ['social', 'challenges', 'live_watch'];
  const guestLocked = isGuestUserId(user.id) && GUEST_LOCKED.includes(activeView);

  const go = (view: ActiveNavView) => {
    setActiveView(view);
    setMoreOpen(false);
  };

  const bottomTabsActive = (id: ActiveNavView | 'more') =>
    id === 'more'
      ? !['dashboard', 'social', 'library'].includes(activeView)
      : activeView === id;

  return (
    <div className="min-h-[100dvh] w-full max-w-full overflow-x-clip flex flex-col lg:flex-row bg-[color:var(--paper)] text-[color:var(--ink)]">
      {/* WEB MODE: grouped left sidebar (desktop only) */}
      {!isPwa && (
        <aside className="hidden lg:flex lg:w-60 xl:w-64 shrink-0 flex-col border-r border-[color:var(--line)] bg-[color:var(--surface)] px-3.5 py-5 sticky top-0 h-[100dvh] overflow-y-auto">
          <div className="flex items-center justify-between px-2 mb-4">
            <button
              type="button"
              onClick={() => go('dashboard')}
              className="flex items-center gap-2.5 text-left min-w-0"
            >
              <BooklitLogo size="sm" showWordmark={false} />
              <div className="min-w-0">
                <div className="font-display font-bold text-lg tracking-tight leading-none">
                  Book<span className="text-[color:var(--accent)]">lit</span>
                </div>
                <div className="text-[10px] text-[color:var(--ink-mute)] mt-1 truncate">
                  @{user.username}
                </div>
              </div>
            </button>
          </div>

          <button
            type="button"
            onClick={() => openSessionFlow()}
            className="btn-ink w-full !text-xs mb-4"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            {activeDraft ? 'Resume timer' : 'Start a session'}
          </button>

          <nav className="flex-1 overflow-y-auto space-y-3.5">
            {SIDEBAR_GROUPS.map((group) => (
              <div key={group.title} className="space-y-0.5">
                <div className="px-3 pb-1 eyebrow">{group.title}</div>
                {group.ids.map((id) => {
                  const item = navMeta(id);
                  const Icon = item.icon;
                  const active = activeView === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => go(id)}
                      className={`relative w-full flex items-center gap-2.5 pl-3 pr-2 py-2 rounded-[0.4rem] text-xs transition ${
                        active
                          ? 'bg-[color:var(--paper)] font-semibold text-[color:var(--ink)] shadow-[inset_2px_0_0_var(--brass)]'
                          : 'text-[color:var(--ink-soft)] hover:bg-[color:var(--paper)]/70'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>

          <div className="pt-3 mt-3 border-t border-[color:var(--line)] space-y-1.5">
            <div className="flex items-center gap-1.5">
              <ThemeToggle compact />
              <InstallAppButton variant="icon" />
              <span className="ml-auto chip">{isOnline ? 'Online' : 'Offline'}</span>
            </div>
            <button
              type="button"
              onClick={() => go('settings')}
              className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl hover:bg-[color:var(--paper)] text-left min-w-0"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate">{user.display_name}</div>
                <div className="text-[11px] text-[color:var(--ink-mute)] truncate">{user.email}</div>
              </div>
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  isOnline ? 'bg-[color:var(--accent)]' : 'bg-signal-warn'
                }`}
              />
            </button>
          </div>
        </aside>
      )}

      {/* Main column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 backdrop-blur-md bg-[color:var(--paper)]/92 px-3 sm:px-6 pt-[calc(env(safe-area-inset-top)+0.625rem)]">
          <div className="max-w-5xl mx-auto flex items-center justify-between gap-2 min-w-0 pb-2">
            <button
              type="button"
              onClick={() => go('dashboard')}
              className={`flex items-center gap-2 min-w-0 ${!isPwa ? 'lg:hidden' : ''}`}
              aria-label="Booklit — Today"
            >
              <BooklitLogo size="sm" showWordmark={false} />
              <span className="font-display text-[15px] font-semibold tracking-tight leading-none">
                Book<span className="text-[color:var(--accent)]">lit</span>
              </span>
            </button>

            {/* The masthead: what page you are on, set like a running head. */}
            <div className="hidden lg:flex flex-col min-w-0">
              <span className="eyebrow eyebrow-brass">Booklit · Folio</span>
              <span className="flex items-baseline gap-2 min-w-0">
                <span className="font-display text-[17px] font-semibold tracking-tight leading-tight">
                  {activeMeta.label}
                </span>
                <span className="text-[11px] text-[color:var(--ink-mute)] truncate">
                  {activeMeta.hint}
                </span>
              </span>
            </div>

            <div className="flex items-center gap-1.5 ml-auto shrink-0">
              {!isOnline && (
                <span className="chip text-signal-warn !border-signal-warn/40">
                  <WifiOff className="w-3 h-3" />
                  <span className="hidden sm:inline">Offline</span> ({pendingSyncCount})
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
                      notify('Sync failed — your changes are still saved on this device.', 'error');
                    } finally {
                      setSyncing(false);
                    }
                  }}
                  className="chip-accent !cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${syncing ? 'animate-spin' : ''}`} />
                  Sync
                </button>
              )}

              {isGuest && (
                <button
                  type="button"
                  onClick={() => promptForAccount('Save this shelf to an account so it follows you.')}
                  className="chip-accent !cursor-pointer"
                  title="This shelf is on this device only"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-[color:var(--accent)] animate-pulse" />
                  <span className="hidden sm:inline">Local shelf</span>
                  <span className="sm:hidden">Local</span>
                </button>
              )}

              <ThemeToggle compact />
              <InstallAppButton variant="icon" />

              <button
                type="button"
                onClick={() => setAddBookModalOpen(true)}
                aria-label="Add a book"
                className="btn-ghost"
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Add book</span>
              </button>
            </div>
          </div>
          <div className="max-w-5xl mx-auto">
            <div className="rule-double" aria-hidden="true" />
          </div>
        </header>

        <main className="flex-1 w-full max-w-5xl mx-auto px-3.5 sm:px-6 py-5 pb-32 lg:pb-12 min-w-0 overflow-x-hidden">
          <InstallPwaAndNotificationBanners />
          {/* Keyed on the destination so every view change gets the same
              settle-in motion; nothing pops. */}
          <div key={activeView} className="view-enter">
          {activeView === 'dashboard' && <DashboardView />}
          {activeView === 'social' &&
            (guestLocked ? <GuestGate scope="social" /> : <SocialView />)}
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
        </main>
      </div>

      {/* Floating session action (both PWA and web on touch layouts) */}
      {isPwa && (
        <button
          type="button"
          onClick={() => openSessionFlow()}
          aria-label="Start reading session"
          className="btn-ink fixed bottom-28 right-4 z-30 !h-12 !px-4 !rounded-full !text-xs active:scale-95"
        >
          <Play className="w-4 h-4 fill-current" />
          {activeDraft ? 'Resume' : 'Read'}
        </button>
      )}

      {/* Four-tab bottom navigation: installed PWA always, web on small screens */}
      <nav
        className={`${
          isPwa ? 'fixed' : 'fixed lg:hidden'
        } bottom-0 inset-x-0 z-40 px-3 pb-[calc(env(safe-area-inset-bottom)+0.6rem)] pointer-events-none`}
      >
        <div className="dock pointer-events-auto max-w-md mx-auto grid grid-cols-4 px-1.5 py-1.5">
          {BOTTOM_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = bottomTabsActive(tab.id);
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (tab.id === 'more') setMoreOpen((prev) => !prev);
                  else go(tab.id);
                }}
                aria-current={active ? 'page' : undefined}
                data-active={active}
                className={`tab-index flex flex-col items-center gap-0.5 py-1.5 text-[10px] transition ${
                  active
                    ? 'text-[color:var(--accent-deep)] font-semibold'
                    : 'text-[color:var(--ink-mute)]'
                }`}
              >
                <Icon className="w-[18px] h-[18px]" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Grouped "More" sheet */}
      {moreOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end justify-center"
          role="dialog"
          aria-modal="true"
          aria-label="More destinations"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl card-paper-lift !rounded-b-none flex flex-col max-h-[85dvh]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="shrink-0 px-4 pt-3 pb-2 border-b border-[color:var(--line)] flex items-center justify-between">
              <span className="flex items-baseline gap-2">
                <span className="eyebrow eyebrow-brass">Folio</span>
                <span className="font-display text-sm font-semibold">More pages</span>
              </span>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Close menu"
                className="p-1.5 rounded-lg text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 py-2 space-y-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]">
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  openSessionFlow();
                }}
                className="btn-ink w-full !text-xs"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                {activeDraft ? 'Resume reading timer' : 'Start reading session'}
              </button>

              {MORE_GROUPS.map((group) => (
                <div key={group.title}>
                  <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[color:var(--ink-mute)]">
                    {group.title}
                  </div>
                  <div className="rounded-2xl border border-[color:var(--line)] overflow-hidden divide-y divide-[color:var(--line)]">
                    {group.ids.map((id) => {
                      const item = navMeta(id);
                      const Icon = item.icon;
                      const active = activeView === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => go(id)}
                          className={`w-full flex items-center gap-3 px-3 py-2.5 text-left text-xs ${
                            active
                              ? 'bg-[color:var(--paper)] font-semibold'
                              : 'hover:bg-[color:var(--paper)]/60'
                          }`}
                        >
                          <Icon className="w-4 h-4 text-[color:var(--accent)] shrink-0" />
                          <span className="min-w-0 flex-1 truncate">
                            {item.label}
                            <span className="block text-[10px] font-normal text-[color:var(--ink-mute)] truncate">
                              {item.hint}
                            </span>
                          </span>
                          <ChevronRight className="w-3.5 h-3.5 text-[color:var(--ink-mute)] shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

              <div>
                <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[color:var(--ink-mute)]">
                  App
                </div>
                <div className="rounded-2xl border border-[color:var(--line)] overflow-hidden divide-y divide-[color:var(--line)]">
                  <InstallAppButton variant="row" />
                  <div className="flex items-center justify-between px-3 py-2.5">
                    <span className="text-xs font-medium">Appearance</span>
                    <ThemeToggle />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      setAddBookModalOpen(true);
                    }}
                    className="w-full flex items-center gap-3 px-3 py-2.5 text-left text-xs font-medium hover:bg-[color:var(--paper)]/60"
                  >
                    <Plus className="w-4 h-4 text-[color:var(--accent)] shrink-0" />
                    Add a book
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <SessionRunnerModal />
      <AddBookModal />
      <BookDetailDrawer />
      <ReaderProfileDrawer />
    </div>
  );
}
