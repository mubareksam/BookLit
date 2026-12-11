'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

/**
 * The index of the ledger. Order is intentional: what you are reading today,
 * then the shelf, then the rooms with other people, then the record.
 */
const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Today', shortLabel: 'Today', icon: Home, hint: 'The current page' },
  {
    id: 'library',
    label: 'Library',
    shortLabel: 'Library',
    icon: BookOpen,
    hint: 'Every book on the shelf',
  },
  { id: 'tbr', label: 'TBR Queue', shortLabel: 'TBR', icon: ListTodo, hint: 'Up next' },
  { id: 'notes', label: 'Notes', shortLabel: 'Notes', icon: NotebookPen, hint: 'Stickies & margins' },
  {
    id: 'social',
    label: 'Feed & Readers',
    shortLabel: 'Feed',
    icon: Users,
    hint: 'Tethers & verified activity',
  },
  {
    id: 'challenges',
    label: 'Arena',
    shortLabel: 'Arena',
    icon: Trophy,
    hint: 'Challenges, duels, sparks',
  },
  {
    id: 'sessions',
    label: 'Sessions & Honesty',
    shortLabel: 'Verify',
    icon: ShieldCheck,
    hint: 'The verified record',
  },
  { id: 'stats', label: 'Analytics', shortLabel: 'Stats', icon: BarChart3, hint: 'Trends & pace' },
  {
    id: 'recommendations',
    label: 'Discover & Recaps',
    shortLabel: 'Discover',
    icon: Compass,
    hint: 'Next reads, recaps',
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
    shortLabel: 'Profile',
    icon: Settings,
    hint: 'Bio, theme, privacy',
  },
];

const NAV_NUMBER = new Map(NAV_ITEMS.map((item, index) => [item.id, String(index + 1).padStart(2, '0')]));

const ViewFallback = () => (
  <div className="space-y-3 pt-2" aria-busy="true" aria-label="Loading view">
    <div className="skeleton h-6 w-36" />
    <div className="skeleton h-36 w-full" />
    <div className="skeleton h-24 w-full" />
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

/** Bottom navigation: four thumb-reachable tabs, the rest behind More. */
const BOTTOM_TABS: Array<{ id: ActiveNavView | 'more'; label: string; icon: NavItem['icon'] }> = [
  { id: 'dashboard', label: 'Today', icon: Home },
  { id: 'library', label: 'Library', icon: BookOpen },
  { id: 'social', label: 'Feed', icon: Users },
  { id: 'more', label: 'More', icon: Layers },
];

const SIDEBAR_GROUPS: Array<{ title: string; ids: ActiveNavView[] }> = [
  { title: 'Read', ids: ['dashboard', 'library', 'tbr', 'notes'] },
  { title: 'Readers', ids: ['social'] },
  { title: 'Compete', ids: ['challenges', 'sessions'] },
  { title: 'Insights', ids: ['stats', 'recommendations', 'live_watch'] },
  { title: 'Account', ids: ['settings'] },
];

const MORE_GROUPS: Array<{ title: string; ids: ActiveNavView[] }> = [
  { title: 'Read', ids: ['tbr', 'notes'] },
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
    signupRequested,
    dismissSignupRequest,
  } = useBooklit();

  const [moreOpen, setMoreOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const moreTriggerRef = useRef<HTMLButtonElement | null>(null);

  // The server-rendered hero exists for the first byte (and for crawlers). Once
  // the app knows who is looking, it steps aside so nobody reads two landings.
  useEffect(() => {
    document.getElementById('booklit-ssr-hero')?.remove();
  }, []);

  const isPwa = interactionProfile === 'pwa';
  const activeMeta = useMemo(() => navMeta(activeView), [activeView]);

  const closeMore = useCallback(() => {
    setMoreOpen(false);
    moreTriggerRef.current?.focus();
  }, []);

  // A sheet over the page is a dialog: Escape closes it, Tab stays inside it,
  // and the page behind does not scroll under the finger.
  useEffect(() => {
    if (!moreOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusables = () =>
      Array.from(
        sheetRef.current?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])'
        ) ?? []
      ).filter((el) => el.offsetParent !== null);

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeMore();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusables();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', onKey);
    const raf = window.requestAnimationFrame(() => focusables()[0]?.focus());
    return () => {
      window.removeEventListener('keydown', onKey);
      window.cancelAnimationFrame(raf);
      document.body.style.overflow = previousOverflow;
    };
  }, [moreOpen, closeMore]);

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

  const go = (view: ActiveNavView) => {
    setActiveView(view);
    setMoreOpen(false);
  };

  const bottomTabsActive = (id: ActiveNavView | 'more') =>
    id === 'more'
      ? !['dashboard', 'library', 'social'].includes(activeView)
      : activeView === id;

  return (
    <div className="min-h-[100dvh] w-full max-w-full overflow-x-clip flex flex-col lg:flex-row bg-[color:var(--paper)] text-[color:var(--ink)]">
      {/* THE SPINE: index tabs down the left on desktop */}
      {!isPwa && (
        <aside aria-label="Sections" className="hidden lg:flex lg:w-[236px] xl:w-[252px] shrink-0 flex-col border-r border-[color:var(--rule)] bg-[color:var(--paper)] px-3 pt-5 pb-4 sticky top-0 h-[100dvh] overflow-y-auto">
          <div className="px-2 mb-5">
            <button
              type="button"
              onClick={() => go('dashboard')}
              className="flex items-center gap-2.5 text-left min-w-0 group"
              aria-label="Booklit reading ledger, home"
            >
              <BooklitLogo size="sm" showWordmark={false} />
              <span className="min-w-0">
                <span className="block font-display font-semibold text-[19px] leading-none tracking-[-0.02em]">
                  Booklit{' '}
                </span>
                <span className="block mt-1 font-mono text-[9.5px] uppercase tracking-[0.18em] text-[color:var(--ink-mute)] truncate">
                  Reading ledger
                </span>
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => openSessionFlow()}
            className="btn-ink w-full !py-2.5 !text-[12px] mb-5"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            {activeDraft ? 'Resume the timer' : 'Start a session'}
          </button>

          <nav className="flex-1" aria-label="Main">
            {SIDEBAR_GROUPS.map((group) => (
              <div key={group.title} className="mb-4 last:mb-0">
                <div className="flex items-center gap-2 px-2 pb-1.5">
                  <span className="font-mono text-[9px] font-semibold uppercase tracking-[0.2em] text-[color:var(--ink-mute)]">
                    {group.title}
                  </span>
                  <span className="h-px flex-1 bg-[color:var(--rule)]" aria-hidden="true" />
                </div>
                <ul>
                  {group.ids.map((id) => {
                    const item = navMeta(id);
                    const Icon = item.icon;
                    const active = activeView === id;
                    return (
                      <li key={id}>
                        <button
                          type="button"
                          onClick={() => go(id)}
                          aria-current={active ? 'page' : undefined}
                          data-active={active}
                          className="index-tab"
                        >
                          <span className="index-num" aria-hidden="true">
                            {NAV_NUMBER.get(id)}
                          </span>
                          <Icon className="w-[15px] h-[15px] shrink-0" aria-hidden="true" />
                          <span className="truncate">{item.label}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </nav>

          <div className="pt-3 mt-3 border-t border-[color:var(--rule)]">
            <div className="flex items-center gap-1 px-1">
              <ThemeToggle compact />
              <InstallAppButton variant="icon" />
              <span
                className={`ml-auto font-mono text-[9px] uppercase tracking-[0.12em] ${
                  isOnline ? 'text-[color:var(--accent)]' : 'text-signal-warn'
                }`}
              >
                {isOnline ? 'Online' : 'Offline'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => go('settings')}
              className="mt-2 w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-[3px] hover:bg-[color:var(--sheet)] text-left min-w-0"
            >
              <span className="min-w-0">
                <span className="block text-[12px] font-semibold truncate">
                  {user.display_name}
                </span>
                <span className="block font-mono text-[10px] text-[color:var(--ink-mute)] truncate">
                  @{user.username}
                </span>
              </span>
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  isOnline ? 'bg-[color:var(--accent)]' : 'bg-signal-warn'
                }`}
              />
            </button>
          </div>
        </aside>
      )}

      {/* THE PAGE */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-[color:var(--paper)] border-b border-[color:var(--rule)] px-3 sm:px-6 pt-[calc(env(safe-area-inset-top)+0.5rem)] pb-2">
          <div className="max-w-[1180px] mx-auto flex items-center justify-between gap-3 min-w-0">
            <button
              type="button"
              onClick={() => go('dashboard')}
              className={`flex items-center gap-2 min-w-0 ${!isPwa ? 'lg:hidden' : ''}`}
              aria-label="Booklit reading ledger, home"
            >
              <BooklitLogo size="sm" showWordmark={false} />
              <span className="font-display font-semibold text-[16px] tracking-[-0.02em]">
                Booklit
              </span>
            </button>

            {!isPwa && (
              <div className="hidden lg:flex items-baseline gap-2.5 min-w-0">
                <span className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-[color:var(--ink-mute)]">
                  {NAV_NUMBER.get(activeView) ?? '00'}
                </span>
                <span className="w-px h-3 bg-[color:var(--rule-strong)]" aria-hidden="true" />
                <span className="font-display text-[15px] font-semibold tracking-[-0.01em] truncate">
                  {activeMeta.label}
                </span>
                <span className="text-[11px] text-[color:var(--ink-mute)] truncate hidden xl:inline">
                  {activeMeta.hint}
                </span>
              </div>
            )}

            <div className="flex items-center gap-1.5 ml-auto shrink-0">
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
                      notify('Sync failed — your changes are still saved on this device.', 'error');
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

              {isGuest && (
                <button
                  type="button"
                  onClick={() => promptForAccount('Save this shelf to an account so it follows you.')}
                  className="chip !cursor-pointer !bg-[color:var(--accent-soft)] !text-[color:var(--accent-deep)] !border-[color:var(--accent)]/25"
                  title="This shelf is on this device only"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-[color:var(--accent)]" aria-hidden="true" />
                  <span className="hidden sm:inline">Local shelf</span>
                  <span className="sm:hidden">Local</span>
                </button>
              )}

              <ThemeToggle compact />
              <InstallAppButton variant="icon" />

              <button
                type="button"
                onClick={() => setAddBookModalOpen(true)}
                aria-label="Add book"
                className="btn-ghost !py-2"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Add book</span>
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1180px] mx-auto px-3.5 sm:px-6 py-5 pb-28 lg:pb-12 min-w-0 overflow-x-hidden">
          <InstallPwaAndNotificationBanners />
          <div key={activeView} className="view-enter">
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
        </main>
      </div>

      {/* Floating session action (touch layouts) */}
      {isPwa && (
        <button
          type="button"
          onClick={() => openSessionFlow()}
          aria-label={activeDraft ? 'Resume reading session' : 'Start reading session'}
          className="btn-ink fixed bottom-24 right-4 z-30 !h-11 !px-4 !rounded-full !text-[12px] active:scale-95"
        >
          <Play className="w-4 h-4 fill-current" aria-hidden="true" />
          {activeDraft ? 'Resume' : 'Read'}
        </button>
      )}

      {/* Bottom navigation: installed PWA always, web on small screens */}
      <nav
        aria-label="Sections"
        className={`${
          isPwa ? 'fixed' : 'fixed lg:hidden'
        } bottom-0 inset-x-0 z-40 pb-[env(safe-area-inset-bottom)] bg-[color:var(--sheet)] border-t border-[color:var(--rule-strong)]`}
      >
        <div className="max-w-md mx-auto grid grid-cols-4">
          {BOTTOM_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = bottomTabsActive(tab.id);
            return (
              <button
                key={tab.id}
                ref={tab.id === 'more' ? moreTriggerRef : undefined}
                type="button"
                onClick={() => {
                  if (tab.id === 'more') setMoreOpen((prev) => !prev);
                  else go(tab.id);
                }}
                aria-current={active ? 'page' : undefined}
                aria-expanded={tab.id === 'more' ? moreOpen : undefined}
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

      {/* More sheet */}
      {moreOpen && (
        <div
          className="fixed inset-0 z-50 dialog-backdrop flex items-end justify-center"
          onClick={closeMore}
        >
          <div
            ref={sheetRef}
            role="dialog"
            aria-modal="true"
            aria-label="More pages"
            className="w-full max-w-md card-paper-lift !rounded-b-none flex flex-col max-h-[86dvh] anim-rise"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="shrink-0 px-4 py-3 border-b border-[color:var(--rule)] flex items-center justify-between">
              <span className="kicker">Index</span>
              <button
                type="button"
                onClick={closeMore}
                aria-label="Close menu"
                className="btn-quiet !p-1.5"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 py-3 space-y-3 pb-[calc(env(safe-area-inset-bottom)+0.9rem)]">
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  openSessionFlow();
                }}
                className="btn-ink w-full !text-[12px]"
              >
                <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                {activeDraft ? 'Resume reading timer' : 'Start reading session'}
              </button>

              {MORE_GROUPS.map((group) => (
                <div key={group.title}>
                  <div className="px-1 pb-1 font-mono text-[9px] font-semibold uppercase tracking-[0.18em] text-[color:var(--ink-mute)]">
                    {group.title}
                  </div>
                  <div className="rounded-[4px] border border-[color:var(--rule)] overflow-hidden divide-y divide-[color:var(--rule)]">
                    {group.ids.map((id) => {
                      const item = navMeta(id);
                      const Icon = item.icon;
                      const active = activeView === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => go(id)}
                          aria-current={active ? 'page' : undefined}
                          className={`w-full flex items-center gap-3 px-3 py-2.5 text-left text-xs ${
                            active
                              ? 'bg-[color:var(--sheet-2)] font-semibold'
                              : 'hover:bg-[color:var(--sheet-2)]/60'
                          }`}
                        >
                          <span className="index-num" aria-hidden="true">
                            {NAV_NUMBER.get(id)}
                          </span>
                          <Icon className="w-4 h-4 text-[color:var(--accent)] shrink-0" aria-hidden="true" />
                          <span className="min-w-0 flex-1 truncate">
                            {item.label}
                            <span className="block text-[10px] font-normal text-[color:var(--ink-mute)] truncate">
                              {item.hint}
                            </span>
                          </span>
                          <ChevronRight
                            className="w-3.5 h-3.5 text-[color:var(--ink-mute)] shrink-0"
                            aria-hidden="true"
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

              <div>
                <div className="px-1 pb-1 font-mono text-[9px] font-semibold uppercase tracking-[0.18em] text-[color:var(--ink-mute)]">
                  App
                </div>
                <div className="rounded-[4px] border border-[color:var(--rule)] overflow-hidden divide-y divide-[color:var(--rule)]">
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
                    className="w-full flex items-center gap-3 px-3 py-2.5 text-left text-xs font-medium hover:bg-[color:var(--sheet-2)]/60"
                  >
                    <Plus className="w-4 h-4 text-[color:var(--accent)] shrink-0" aria-hidden="true" />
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
