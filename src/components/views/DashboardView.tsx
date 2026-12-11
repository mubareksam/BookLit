'use client';

import React, { useMemo } from 'react';
import { format, isSameDay } from 'date-fns';
import {
  AlertTriangle,
  Award,
  BookOpen,
  ChevronRight,
  Clock,
  Flame,
  Play,
  Plus,
  ShieldCheck,
  Swords,
  Trophy,
  Users,
} from 'lucide-react';
import { useBooklit } from '@/context/BooklitContext';
import { GENRE_META } from '@/lib/types';
import { predictBookFinish } from '@/lib/domain/speedModel';
import { computeReaderHonesty, normalizeTrustScore } from '@/lib/domain/trust';
import { computeAchievementBadges } from '@/lib/domain/badges';

/**
 * Today — the front page of the ledger.
 *
 * One sheet of work on the left, the day's figures in the margin on the right.
 * The numbers that matter (minutes against the goal, the streak, the honest
 * rate) are read once, in one place; nothing is repeated as a badge.
 */
export function DashboardView() {
  const {
    user,
    books,
    sessions,
    challenges,
    duels,
    activeDraft,
    openSessionFlow,
    setAddBookModalOpen,
    setSelectedBookId,
    setSelectedReaderUsername,
    setActiveView,
    activityFeed,
    readers,
  } = useBooklit();

  const booksById = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);
  const verifiedSessions = useMemo(
    () => sessions.filter((s) => s.verified && !s.strike_issued),
    [sessions]
  );

  const primaryReading = useMemo(
    () => books.find((b) => b.status === 'reading') ?? null,
    [books]
  );

  const todaySessions = useMemo(() => {
    const now = new Date();
    return sessions.filter((s) => isSameDay(new Date(s.ended_at), now));
  }, [sessions]);

  const todayMinutes = useMemo(
    () => Math.round(todaySessions.reduce((acc, s) => acc + s.actual_minutes, 0)),
    [todaySessions]
  );

  const todayPages = useMemo(
    () =>
      todaySessions.reduce((acc, s) => acc + Math.max(0, s.end_page - s.start_page), 0),
    [todaySessions]
  );

  const activeStrikes = useMemo(
    () => sessions.filter((s) => s.strike_issued && !s.strike_cured_at),
    [sessions]
  );

  const honesty = useMemo(
    () => computeReaderHonesty({ sessions, strikeCount: user?.strike_count ?? 0 }),
    [sessions, user?.strike_count]
  );

  const primaryPred = useMemo(() => {
    if (!primaryReading) return null;
    return predictBookFinish(primaryReading, verifiedSessions, booksById);
  }, [primaryReading, verifiedSessions, booksById]);

  const dailyGoal = user?.reading_goal_type === 'minutes_day' ? user.reading_goal_target : 30;
  const dailyPct = Math.min(100, Math.round((todayMinutes / Math.max(5, dailyGoal)) * 100));
  const minutesLeft = Math.max(0, dailyGoal - todayMinutes);

  const myChallenges = useMemo(
    () => challenges.filter((c) => c.participants.some((p) => p.userId === user?.id)),
    [challenges, user?.id]
  );

  const myActiveDuels = useMemo(
    () =>
      duels.filter(
        (d) =>
          d.status === 'active' &&
          (d.challenger.userId === user?.id || d.opponent?.userId === user?.id)
      ),
    [duels, user?.id]
  );

  const badgeSummary = useMemo(() => {
    if (!user) return null;
    return computeAchievementBadges({
      userId: user.id,
      streakCount: user.streak_count ?? 0,
      books,
      sessions,
      challenges,
      duels,
    });
  }, [user, books, sessions, challenges, duels]);

  const today = new Date();
  const handNote = primaryReading
    ? todayMinutes >= dailyGoal
      ? 'goal met — anything now is gravy.'
      : `${minutesLeft}m left to close today’s page.`
    : 'pick up a book and start the clock.';

  const greeting = (() => {
    const first = user?.display_name?.split(' ')[0];
    if (!first) return 'Your reading day.';
    const hour = today.getHours();
    const word = hour < 12 ? 'Morning' : hour < 18 ? 'Afternoon' : 'Evening';
    return `${word}, ${first}.`;
  })();

  const bookProgress = primaryReading
    ? Math.min(
        100,
        Math.round((primaryReading.current_page / Math.max(1, primaryReading.page_count)) * 100)
      )
    : 0;

  return (
    <div className="space-y-6 pb-20 min-w-0">
      {/* MASTHEAD ------------------------------------------------------------ */}
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pb-4 border-b border-[color:var(--rule-strong)]">
        <div className="min-w-0">
          <div className="kicker">
            <span>{format(today, 'EEEE d MMMM')}</span>
            <span className="text-[color:var(--rule-strong)]" aria-hidden="true">
              /
            </span>
            <span>Today’s page</span>
          </div>
          <h1 className="page-title mt-1.5 truncate">{greeting}</h1>
          <p className="hand mt-0.5 text-[19px]">{handNote}</p>
        </div>
        <div className="flex w-full sm:w-auto items-center justify-between sm:justify-end gap-4 shrink-0 pb-0.5">
          <div className="sm:text-right">
            <div className="kicker !tracking-[0.14em] sm:justify-end">Honest rate</div>
            <div className="mt-1 flex items-baseline gap-1 sm:justify-end">
              <span className="font-display text-[26px] font-semibold leading-none tnum">
                {honesty.score}
              </span>
              <span className="font-mono text-[10px] text-[color:var(--ink-mute)]">/1000</span>
            </div>
          </div>
          <div className={`stamp ${activeStrikes.length > 0 ? 'stamp-signal' : ''}`}>
            <ShieldCheck className="w-3 h-3" aria-hidden="true" />
            {activeStrikes.length > 0 ? `${activeStrikes.length} strike` : 'In good standing'}
          </div>
        </div>
      </header>

      {activeStrikes.length > 0 && (
        <div className="border-l-2 border-signal-warn bg-signal-warn/[0.06] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertTriangle className="w-4 h-4 text-signal-warn shrink-0" aria-hidden="true" />
            <p className="text-xs min-w-0">
              <span className="font-semibold">
                {activeStrikes.length} curable strike{activeStrikes.length > 1 ? 's' : ''}
              </span>{' '}
              <span className="text-[color:var(--ink-soft)]">
                — a verified 10-minute session within 7 days clears it.
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => openSessionFlow(activeStrikes[0].book_id, activeStrikes[0].id)}
            className="btn-ghost !border-signal-warn !text-signal-warn shrink-0"
          >
            Cure the strike
          </button>
        </div>
      )}

      {/* THE SHEET + THE MARGIN --------------------------------------------- */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 space-y-5 min-w-0">
          {/* Reading now */}
          <section className="card-paper" aria-labelledby="reading-now-heading">
            <div className="ledger-head px-5 pt-4">
              <h2
                id="reading-now-heading"
                className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.18em] text-[color:var(--ink-mute)]"
              >
                Reading now
              </h2>
            </div>

            {primaryReading ? (
              <div className="px-5 pb-5 flex flex-col sm:flex-row gap-5 min-w-0">
                {/* A book spine, drawn with rules rather than a gradient. */}
                <button
                  type="button"
                  onClick={() => setSelectedBookId(primaryReading.id)}
                  className="relative hidden sm:flex w-[74px] h-[104px] shrink-0 items-end p-2.5 pl-3.5 text-left overflow-hidden shadow-paper"
                  style={{ backgroundColor: 'var(--accent-deep)' }}
                  aria-label={`Open ${primaryReading.title}`}
                >
                  <span
                    className="absolute inset-y-0 left-0 w-[3px] bg-black/25"
                    aria-hidden="true"
                  />
                  <span
                    className="absolute inset-y-0 left-[3px] w-px bg-white/15"
                    aria-hidden="true"
                  />
                  <span className="relative font-display text-[10.5px] font-semibold leading-tight text-[color:var(--paper)] line-clamp-4">
                    {primaryReading.title}
                  </span>
                </button>

                <div className="flex-1 min-w-0 space-y-2.5">
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="chip-accent">
                      {primaryReading.medium_default === 'audio'
                        ? 'Audiobook'
                        : primaryReading.medium_default === 'ebook'
                          ? 'E-reader'
                          : 'Physical'}
                    </span>
                    <span className="text-[color:var(--ink-mute)] truncate">
                      {GENRE_META[primaryReading.genre[0]]?.label ?? 'Reading'}
                    </span>
                  </div>

                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => setSelectedBookId(primaryReading.id)}
                      className="font-display text-[22px] sm:text-[25px] font-semibold tracking-[-0.02em] text-left hover:text-[color:var(--accent)] transition truncate block max-w-full leading-tight"
                    >
                      {primaryReading.title}
                    </button>
                    <p className="text-[12px] text-[color:var(--ink-soft)] truncate">
                      {primaryReading.author}
                    </p>
                  </div>

                  <div className="space-y-1.5 pt-0.5">
                    <div className="flex justify-between items-baseline text-[11px]">
                      <span className="font-mono tnum text-[color:var(--ink-soft)]">
                        p.{primaryReading.current_page} / {primaryReading.page_count}
                      </span>
                      {primaryPred ? (
                        <span className="text-[color:var(--accent)] font-semibold">
                          {primaryPred.formattedExpected} left
                        </span>
                      ) : (
                        <span className="text-[color:var(--ink-mute)]">{bookProgress}%</span>
                      )}
                    </div>
                    {/* Ruler: ticks every 5%, ink to where you are. */}
                    <div className="relative h-[9px] border border-[color:var(--rule-strong)] bg-[color:var(--sheet-2)] overflow-hidden">
                      <div
                        className="absolute inset-y-0 left-0 bg-[color:var(--accent)] transition-all"
                        style={{ width: `${bookProgress}%` }}
                      />
                      <div
                        className="absolute inset-0"
                        aria-hidden="true"
                        style={{
                          backgroundImage:
                            'repeating-linear-gradient(to right, transparent 0 calc(5% - 1px), color-mix(in srgb, var(--ink) 22%, transparent) calc(5% - 1px) 5%)',
                        }}
                      />
                    </div>
                  </div>

                  <div className="pt-1 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => openSessionFlow(primaryReading.id)}
                      className="btn-ink"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                      {activeDraft ? 'Resume timer' : 'Start session'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedBookId(primaryReading.id)}
                      className="btn-ghost"
                    >
                      Book details
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="px-5 pb-6 pt-1">
                <div className="empty-sheet px-5 py-7 text-center">
                  <BookOpen
                    className="w-5 h-5 mx-auto text-[color:var(--accent)]"
                    aria-hidden="true"
                  />
                  <h3 className="mt-2.5 font-display text-[20px] font-semibold tracking-[-0.02em]">
                    The first page is blank
                  </h3>
                  <p className="hand mt-1 text-[19px]">
                    add the book in your hands and we’ll keep the pace honest.
                  </p>
                  <button
                    type="button"
                    onClick={() => setAddBookModalOpen(true)}
                    className="btn-ink mt-4"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    Add your first book
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* The log */}
          <section className="card-paper" aria-labelledby="log-heading">
            <div className="ledger-head px-5 pt-4">
              <h2
                id="log-heading"
                className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.18em] text-[color:var(--ink-mute)]"
              >
                The log
              </h2>
              {sessions.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveView('sessions')}
                  className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[color:var(--accent)] hover:underline shrink-0"
                >
                  All entries
                </button>
              )}
            </div>

            {sessions.length === 0 ? (
              <p className="px-5 pb-6 pt-1 hand text-[19px] text-center">
                nothing logged yet — the first entry is always the hardest.
              </p>
            ) : (
              <ul className="px-5 pb-3">
                {sessions
                  .slice(-4)
                  .reverse()
                  .map((s) => {
                    const bk = booksById.get(s.book_id);
                    return (
                      <li
                        key={s.id}
                        className="ledger-row !py-2.5 items-center text-xs min-w-0"
                      >
                        <span className="font-mono tnum text-[color:var(--ink-mute)] w-12 shrink-0">
                          {format(new Date(s.ended_at), 'd MMM')}
                        </span>
                        <span className="font-medium truncate min-w-0">{bk?.title ?? 'Book'}</span>
                        <span className="leader hidden sm:block" aria-hidden="true" />
                        <span className="font-mono tnum text-[color:var(--ink-soft)] shrink-0">
                          p.{s.start_page}–{s.end_page}
                        </span>
                        <span className="font-mono tnum text-[color:var(--ink-soft)] w-12 text-right shrink-0">
                          {Math.round(s.actual_minutes)}m
                        </span>
                        <span
                          className={`font-mono tnum text-[10px] px-1.5 py-0.5 rounded-[2px] border shrink-0 ${
                            s.verified
                              ? 'border-[color:var(--accent)]/35 text-[color:var(--accent)] bg-[color:var(--accent-soft)]/50'
                              : 'border-[color:var(--rule)] text-[color:var(--ink-mute)]'
                          }`}
                          title={s.verified ? 'Verified session' : 'Unverified session'}
                        >
                          {normalizeTrustScore(s.trust_score, s.trust_scale)}
                        </span>
                      </li>
                    );
                  })}
              </ul>
            )}
          </section>

          {/* The rest of the desk, as an index rather than three cards */}
          <section className="card-paper divide-y divide-[color:var(--rule)]" aria-label="More of the desk">
            <button
              type="button"
              onClick={() => setActiveView('social')}
              className="w-full text-left px-5 py-3 flex items-center gap-3 min-w-0 hover:bg-[color:var(--sheet-2)]/50 transition-colors"
            >
              <Users className="w-4 h-4 text-[color:var(--accent)] shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span className="text-[12.5px] font-semibold">Feed &amp; readers</span>
                  <span className="chip">{readers.length}</span>
                </span>
                <span className="block text-[11px] text-[color:var(--ink-mute)] truncate">
                  {activityFeed[0]
                    ? `@${activityFeed[0].actorUsername} ${activityFeed[0].summary}`
                    : 'Verified sessions from the readers you tether appear here.'}
                </span>
              </span>
              <ChevronRight
                className="w-4 h-4 text-[color:var(--ink-mute)] shrink-0"
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              onClick={() => setActiveView('challenges')}
              className="w-full text-left px-5 py-3 flex items-center gap-3 min-w-0 hover:bg-[color:var(--sheet-2)]/50 transition-colors"
            >
              {myActiveDuels.length > 0 ? (
                <Swords className="w-4 h-4 text-[color:var(--accent)] shrink-0" aria-hidden="true" />
              ) : (
                <Trophy className="w-4 h-4 text-[color:var(--accent)] shrink-0" aria-hidden="true" />
              )}
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span className="text-[12.5px] font-semibold">Arena</span>
                  {myChallenges.length + myActiveDuels.length > 0 && (
                    <span className="chip">
                      {myChallenges.length} challenge
                      {myChallenges.length === 1 ? '' : 's'} · {myActiveDuels.length} duel
                      {myActiveDuels.length === 1 ? '' : 's'}
                    </span>
                  )}
                </span>
                <span className="block text-[11px] text-[color:var(--ink-mute)] truncate">
                  {myActiveDuels[0]?.title ||
                    myChallenges[0]?.title ||
                    'Compete live against friends or open lobbies.'}
                </span>
              </span>
              <ChevronRight
                className="w-4 h-4 text-[color:var(--ink-mute)] shrink-0"
                aria-hidden="true"
              />
            </button>

            {badgeSummary && user && (
              <button
                type="button"
                onClick={() => setSelectedReaderUsername(user.username)}
                className="w-full text-left px-5 py-3 flex items-center gap-3 min-w-0 hover:bg-[color:var(--sheet-2)]/50 transition-colors"
              >
                <Award className="w-4 h-4 text-signal-warn shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="text-[12.5px] font-semibold">
                    {badgeSummary.rankTitle}
                    <span className="ml-1.5 font-mono text-[10px] font-normal text-[color:var(--ink-mute)]">
                      {badgeSummary.badges.filter((b) => b.unlocked).length}/
                      {badgeSummary.badges.length} badges
                    </span>
                  </span>
                  <span className="block text-[11px] text-[color:var(--ink-mute)] truncate">
                    @{user.username} · {badgeSummary.duelWins}W–{badgeSummary.duelLosses}L duels
                  </span>
                </span>
                <ChevronRight
                  className="w-4 h-4 text-[color:var(--ink-mute)] shrink-0"
                  aria-hidden="true"
                />
              </button>
            )}
          </section>
        </div>

        {/* THE MARGIN ------------------------------------------------------ */}
        <aside aria-label="Today’s figures" className="lg:col-span-4 space-y-5 min-w-0">
          <section className="card-paper p-5" aria-labelledby="goal-heading">
            <div className="flex items-center justify-between">
              <h2
                id="goal-heading"
                className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.18em] text-[color:var(--ink-mute)] flex items-center gap-1.5"
              >
                <Clock className="w-3 h-3" aria-hidden="true" /> Today’s goal
              </h2>
              <span className="font-mono tnum text-[10px] text-[color:var(--ink-mute)]">
                {todayMinutes} / {dailyGoal} min
              </span>
            </div>

            <div className="mt-3 flex items-end gap-2">
              <span className="font-display text-[54px] font-semibold leading-[0.85] tracking-[-0.04em] tnum">
                {dailyPct}
              </span>
              <span className="mb-1.5 text-[11px] text-[color:var(--ink-mute)] leading-tight">
                per cent
                <br />
                of the page
              </span>
            </div>

            <div className="mt-4 relative h-[14px] border border-[color:var(--rule-strong)] bg-[color:var(--sheet-2)] overflow-hidden">
              <div
                className="absolute inset-y-0 left-0 bg-[color:var(--accent)] transition-all"
                style={{ width: `${dailyPct}%` }}
              />
              <div
                className="absolute inset-0"
                aria-hidden="true"
                style={{
                  backgroundImage:
                    'repeating-linear-gradient(to right, transparent 0 calc(10% - 1px), color-mix(in srgb, var(--ink) 20%, transparent) calc(10% - 1px) 10%)',
                }}
              />
            </div>

            <p className="hand mt-2 text-[18px]">
              {todayMinutes >= dailyGoal
                ? 'the page is closed for today.'
                : todayMinutes === 0
                  ? 'no session yet today.'
                  : 'one more sitting closes the page.'}
            </p>

            <dl className="mt-4 pt-3 border-t border-[color:var(--rule)] space-y-0">
              <div className="ledger-row">
                <dt className="text-[11px] text-[color:var(--ink-soft)] flex items-center gap-1.5">
                  <Flame className="w-3 h-3" aria-hidden="true" /> Streak
                </dt>
                <dd className="leader" aria-hidden="true" />
                <dd className="font-display text-[17px] font-semibold tnum leading-none">
                  {user?.streak_count ?? 0}d
                </dd>
              </div>
              <div className="ledger-row">
                <dt className="text-[11px] text-[color:var(--ink-soft)]">Pages today</dt>
                <dd className="leader" aria-hidden="true" />
                <dd className="font-display text-[17px] font-semibold tnum leading-none">
                  {todayPages}
                </dd>
              </div>
              <div className="ledger-row">
                <dt className="text-[11px] text-[color:var(--ink-soft)]">Sessions today</dt>
                <dd className="leader" aria-hidden="true" />
                <dd className="font-display text-[17px] font-semibold tnum leading-none">
                  {todaySessions.length}
                </dd>
              </div>
            </dl>
          </section>

          {primaryPred && primaryReading && (
            <section className="card-paper p-4">
              <div className="kicker">Forecast</div>
              <p className="mt-1.5 text-[12.5px] leading-snug text-[color:var(--ink-soft)]">
                At your measured pace you finish{' '}
                <span className="font-semibold text-[color:var(--ink)]">
                  {primaryReading.title}
                </span>{' '}
                in{' '}
                <span className="font-semibold text-[color:var(--accent)]">
                  {primaryPred.formattedExpected}
                </span>
                .
              </p>
            </section>
          )}

          <section className="card-paper p-4">
            <div className="kicker">A note to self</div>
            <p className="hand mt-1.5 text-[19px] leading-snug">
              {todaySessions.length > 0
                ? 'one page more than yesterday is still the whole game.'
                : 'a session does not have to be long. it has to be true.'}
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
