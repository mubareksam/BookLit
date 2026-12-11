'use client';

import React, { useMemo } from 'react';
import { format, isSameDay } from 'date-fns';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BookOpen,
  ChevronRight,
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
import { Empty, Panel } from '@/components/ui/Spread';
import { FlipNumber, InkRule, StreakThread } from '@/components/motion/Ink';

/**
 * Today — the cover of the reading ledger.
 *
 * The page opens with a spruce cover band: the day, the book in hand and the
 * three numbers that define it (goal, streak, honest rate). Below the cover the
 * desk continues as ruled panels — the log, the rooms, the forecast.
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
    () => books.find((b) => b.status === 'reading') ?? books[0] ?? null,
    [books]
  );

  const todaySessions = useMemo(
    () => sessions.filter((s) => isSameDay(new Date(s.ended_at), new Date())),
    [sessions]
  );

  const todayMinutes = Math.round(
    todaySessions.reduce((acc, s) => acc + s.actual_minutes, 0)
  );
  const todayPages = todaySessions.reduce(
    (acc, s) => acc + Math.max(0, s.end_page - s.start_page),
    0
  );

  const activeStrikes = useMemo(
    () => sessions.filter((s) => s.strike_issued && !s.strike_cured_at),
    [sessions]
  );

  const honesty = useMemo(
    () => computeReaderHonesty({ sessions, strikeCount: user?.strike_count ?? 0 }),
    [sessions, user?.strike_count]
  );

  const primaryPred = useMemo(
    () => (primaryReading ? predictBookFinish(primaryReading, verifiedSessions, booksById) : null),
    [primaryReading, verifiedSessions, booksById]
  );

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

  const readDays = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const day = new Date();
      day.setDate(day.getDate() - (6 - i));
      return sessions.some((s) => isSameDay(new Date(s.ended_at), day));
    });
  }, [sessions]);

  const dayTitles = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const day = new Date();
        day.setDate(day.getDate() - (6 - i));
        const minutes = sessions
          .filter((s) => isSameDay(new Date(s.ended_at), day))
          .reduce((acc, s) => acc + s.actual_minutes, 0);
        return `${format(day, 'EEE d MMM')} — ${Math.round(minutes)} min`;
      }),
    [sessions]
  );

  const today = new Date();
  const hour = today.getHours();
  const greeting = user?.display_name?.split(' ')[0]
    ? `${hour < 12 ? 'Morning' : hour < 18 ? 'Afternoon' : 'Evening'}, ${
        user.display_name.split(' ')[0]
      }.`
    : 'Your reading day.';

  const progress = primaryReading
    ? Math.min(
        100,
        Math.round((primaryReading.current_page / Math.max(1, primaryReading.page_count)) * 100)
      )
    : 0;

  return (
    <div className="space-y-6 min-w-0">
      {/* COVER */}
      <section
        className="relative overflow-hidden rounded-[8px]"
        style={{ backgroundColor: 'var(--accent-deep)', color: 'var(--paper)' }}
        aria-label="Today"
      >
        <div className="grid lg:grid-cols-12">
          <div className="lg:col-span-7 p-6 sm:p-8 lg:p-10 min-w-0">
            <div className="flex items-center gap-2.5 font-mono text-[9px] uppercase tracking-[0.2em] text-[color:var(--paper)]/65">
              <span>{format(today, 'EEEE d MMMM')}</span>
              <span className="w-6 h-px bg-current opacity-50" aria-hidden="true" />
              <span>{todayMinutes >= dailyGoal ? 'Page closed' : 'In progress'}</span>
            </div>

            <h1
              className="mt-3 font-display text-[clamp(2.1rem,4vw,3.4rem)] font-semibold leading-[0.98] tracking-[-0.035em] text-balance"
              style={{ color: 'var(--paper)' }}
            >
              {greeting}
            </h1>
            <p className="hand mt-2 text-[21px] opacity-90" style={{ color: 'var(--paper)' }}>
              {primaryReading
                ? todayMinutes >= dailyGoal
                  ? 'goal met — anything now is gravy.'
                  : `${minutesLeft} minutes left to close today’s page.`
                : 'pick up a book and start the clock.'}
            </p>

            {primaryReading ? (
              <div className="mt-7 pt-5 border-t border-[color:var(--paper)]/20">
                <div className="flex items-start justify-between gap-4">
                  <button
                    type="button"
                    onClick={() => setSelectedBookId(primaryReading.id)}
                    aria-label={`Open ${primaryReading.title}`}
                    className="bookmark-card relative hidden sm:flex w-[62px] h-[88px] shrink-0 items-end p-2 pl-2.5 text-left overflow-hidden shadow-paper"
                    style={{ backgroundColor: 'var(--paper)' }}
                  >
                    <span
                      className="absolute inset-y-0 left-0 w-[4px]"
                      style={{ backgroundColor: 'var(--accent-deep)' }}
                      aria-hidden="true"
                    />
                    <span
                      className="bookmark-ribbon absolute top-0 right-1.5 w-[7px] h-[20px]"
                      style={{
                        backgroundColor: 'var(--accent-deep)',
                        clipPath: 'polygon(0 0, 100% 0, 100% 100%, 50% 76%, 0 100%)',
                      }}
                      aria-hidden="true"
                    />
                    <span className="relative font-display text-[9px] font-semibold leading-tight text-[color:var(--ink)] line-clamp-4">
                      {primaryReading.title}
                    </span>
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="font-mono text-[9px] uppercase tracking-[0.18em] text-[color:var(--paper)]/60">
                      Reading now
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedBookId(primaryReading.id)}
                      className="mt-1 block text-left font-display text-[24px] sm:text-[28px] font-semibold tracking-[-0.02em] truncate max-w-full hover:underline decoration-1 underline-offset-4"
                      style={{ color: 'var(--paper)' }}
                    >
                      {primaryReading.title}
                    </button>
                    <p className="text-[12px] text-[color:var(--paper)]/65 truncate">
                      {primaryReading.author}
                      <span className="mx-1.5">·</span>
                      {GENRE_META[primaryReading.genre[0]]?.label}
                    </p>
                  </div>
                  {primaryPred && (
                    <div className="text-right shrink-0 hidden sm:block">
                      <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-[color:var(--paper)]/55">
                        Finish in
                      </div>
                      <div className="font-display text-[20px] font-semibold tnum">
                        {primaryPred.formattedExpected}
                      </div>
                    </div>
                  )}
                </div>

                <div className="mt-4">
                  <div className="flex justify-between font-mono tnum text-[10px] text-[color:var(--paper)]/65">
                    <span>
                      page {primaryReading.current_page} of {primaryReading.page_count}
                    </span>
                    <span>{progress}%</span>
                  </div>
                  <InkRule
                    pct={progress}
                    tone="paper"
                    thickness={10}
                    className="mt-1.5"
                    delay={420}
                  />
                </div>

                <div className="mt-5 flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => openSessionFlow(primaryReading.id)}
                    className="inline-flex items-center gap-2 rounded-[4px] px-4 py-2.5 text-[12px] font-semibold transition-transform active:translate-y-px"
                    style={{ backgroundColor: 'var(--paper)', color: 'var(--accent-deep)' }}
                  >
                    <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    {activeDraft ? 'Resume the timer' : 'Start a session'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedBookId(primaryReading.id)}
                    className="inline-flex items-center gap-2 rounded-[4px] px-4 py-2.5 text-[12px] font-semibold border border-[color:var(--paper)]/35 hover:border-[color:var(--paper)]/70 transition-colors"
                    style={{ color: 'var(--paper)' }}
                  >
                    Book details
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-7 pt-5 border-t border-[color:var(--paper)]/20">
                <p className="text-[13px] text-[color:var(--paper)]/75 max-w-md">
                  The first page is blank. Add the book in your hands and Booklit keeps the pace
                  honest.
                </p>
                <button
                  type="button"
                  onClick={() => setAddBookModalOpen(true)}
                  className="mt-4 inline-flex items-center gap-2 rounded-[4px] px-4 py-2.5 text-[12px] font-semibold"
                  style={{ backgroundColor: 'var(--paper)', color: 'var(--accent-deep)' }}
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Add your first book
                </button>
              </div>
            )}
          </div>

          {/* The three numbers, on the cover's spine */}
          <div className="lg:col-span-5 grid grid-cols-3 lg:grid-cols-1 border-t lg:border-t-0 lg:border-l border-[color:var(--paper)]/20">
            <figure className="p-3.5 sm:p-6 lg:px-8 lg:py-6 flex lg:items-baseline lg:justify-between gap-2 border-r lg:border-r-0 lg:border-b border-[color:var(--paper)]/15">
              <div>
                <figcaption className="font-mono text-[9px] uppercase tracking-[0.16em] text-[color:var(--paper)]/55">
                  Today’s goal
                </figcaption>
                <FlipNumber
                  value={dailyPct}
                  className="mt-1 font-display text-[25px] sm:text-[30px] lg:text-[34px] font-semibold leading-none tnum"
                  suffix={
                    <span className="text-[11px] sm:text-[13px] font-normal text-[color:var(--paper)]/55">
                      %
                    </span>
                  }
                />
              </div>
              <span className="hidden lg:block font-mono text-[10px] tnum text-[color:var(--paper)]/60 pb-0.5">
                {todayMinutes}/{dailyGoal}m
              </span>
            </figure>

            <figure className="p-3.5 sm:p-6 lg:px-8 lg:py-6 flex lg:items-baseline lg:justify-between gap-2 border-r lg:border-r-0 lg:border-b border-[color:var(--paper)]/15">
              <div className="min-w-0">
                <figcaption className="font-mono text-[9px] uppercase tracking-[0.16em] text-[color:var(--paper)]/55">
                  Streak
                </figcaption>
                <FlipNumber
                  value={user?.streak_count ?? 0}
                  className="mt-1 font-display text-[25px] sm:text-[30px] lg:text-[34px] font-semibold leading-none tnum"
                  suffix={
                    <span className="text-[11px] sm:text-[13px] font-normal text-[color:var(--paper)]/55">
                      d
                    </span>
                  }
                />
                <div className="mt-2 max-w-[150px] opacity-95">
                  <StreakThread days={readDays} titles={dayTitles} compact tone="paper" />
                </div>
              </div>
              <Flame className="hidden lg:block w-4 h-4 text-[color:var(--paper)]/45 shrink-0" aria-hidden="true" />
            </figure>

            <figure className="p-3.5 sm:p-6 lg:px-8 lg:py-6 flex lg:items-baseline lg:justify-between gap-2">
              <div>
                <figcaption className="font-mono text-[9px] uppercase tracking-[0.16em] text-[color:var(--paper)]/55">
                  Honest rate
                </figcaption>
                <FlipNumber
                  value={honesty.score}
                  className="mt-1 font-display text-[25px] sm:text-[30px] lg:text-[34px] font-semibold leading-none tnum"
                  suffix={
                    <span className="hidden sm:inline text-[13px] font-normal text-[color:var(--paper)]/55">
                      /1000
                    </span>
                  }
                />
              </div>
              <ShieldCheck className="hidden lg:block w-4 h-4 text-[color:var(--paper)]/45" aria-hidden="true" />
            </figure>
          </div>
        </div>
      </section>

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

      {/* THE DESK */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-6 min-w-0">
          <Panel
            title="The log"
            aside={
              sessions.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setActiveView('sessions')}
                  className="font-mono text-[9px] uppercase tracking-[0.12em] text-[color:var(--accent)] hover:underline"
                >
                  All {sessions.length}
                </button>
              ) : null
            }
            bodyClassName="px-5 py-4"
          >
            {sessions.length === 0 ? (
              <p className="hand text-[19px] text-center py-4">
                nothing logged yet — the first entry is always the hardest.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[440px]">
                  <thead>
                    <tr className="font-mono text-[9px] uppercase tracking-[0.12em] text-[color:var(--ink-mute)]">
                      <th className="font-normal py-1.5 pr-3">Date</th>
                      <th className="font-normal py-1.5 pr-3">Book</th>
                      <th className="font-normal py-1.5 pr-3 text-right">Pages</th>
                      <th className="font-normal py-1.5 pr-3 text-right">Minutes</th>
                      <th className="font-normal py-1.5 text-right">Trust</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sessions
                      .slice(-5)
                      .reverse()
                      .map((s, rowIdx) => {
                        const bk = booksById.get(s.book_id);
                        return (
                          <tr
                            key={s.id}
                            className="ink-in border-t border-[color:var(--rule)] text-[12px]"
                            style={{ animationDelay: `${120 + rowIdx * 40}ms` }}
                          >
                            <td className="py-2.5 pr-3 font-mono tnum text-[color:var(--ink-mute)] whitespace-nowrap">
                              {format(new Date(s.ended_at), 'd MMM')}
                            </td>
                            <td className="py-2.5 pr-3 max-w-[220px]">
                              <button
                                type="button"
                                onClick={() => bk && setSelectedBookId(bk.id)}
                                className="truncate max-w-full hover:text-[color:var(--accent)] text-left"
                              >
                                {bk?.title ?? 'Book'}
                              </button>
                            </td>
                            <td className="py-2.5 pr-3 text-right font-mono tnum">
                              {s.end_page - s.start_page}
                            </td>
                            <td className="py-2.5 pr-3 text-right font-mono tnum">
                              {Math.round(s.actual_minutes)}
                            </td>
                            <td className="py-2.5 text-right">
                              <span
                                className={`font-mono tnum text-[10px] px-1.5 py-0.5 rounded-[2px] border ${
                                  s.verified
                                    ? 'border-[color:var(--accent)]/35 text-[color:var(--accent)] bg-[color:var(--accent-soft)]/50'
                                    : 'border-[color:var(--rule)] text-[color:var(--ink-mute)]'
                                }`}
                              >
                                {normalizeTrustScore(s.trust_score, s.trust_scale)}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <div className="grid sm:grid-cols-2 gap-6 min-w-0">
            <Panel title="Today" bodyClassName="px-5 py-4">
              <dl>
                <div className="ledger-row">
                  <dt className="text-[11.5px] text-[color:var(--ink-soft)]">Pages turned</dt>
                  <dd className="leader" aria-hidden="true" />
                  <dd className="font-display text-[19px] font-semibold tnum leading-none">
                    {todayPages}
                  </dd>
                </div>
                <div className="ledger-row">
                  <dt className="text-[11.5px] text-[color:var(--ink-soft)]">Sessions</dt>
                  <dd className="leader" aria-hidden="true" />
                  <dd className="font-display text-[19px] font-semibold tnum leading-none">
                    {todaySessions.length}
                  </dd>
                </div>
                <div className="ledger-row">
                  <dt className="text-[11.5px] text-[color:var(--ink-soft)]">Minutes</dt>
                  <dd className="leader" aria-hidden="true" />
                  <dd className="font-display text-[19px] font-semibold tnum leading-none">
                    {todayMinutes}
                  </dd>
                </div>
              </dl>
            </Panel>

            <Panel title="Forecast" bodyClassName="px-5 py-4">
              {primaryPred && primaryReading ? (
                <>
                  <p className="text-[12.5px] leading-relaxed text-[color:var(--ink-soft)]">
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

                </>
              ) : (
                <p className="hand text-[18px]">add a book and the forecast writes itself.</p>
              )}
            </Panel>
          </div>
        </div>

        <div className="lg:col-span-4 space-y-6 min-w-0">
          <Panel title="The rooms" bodyClassName="py-1">
            <button
              type="button"
              onClick={() => setActiveView('social')}
              className="w-full text-left px-4 py-3 flex items-center gap-3 min-w-0 hover:bg-[color:var(--sheet-2)]/50 transition-colors"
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
                    : 'Verified sessions from readers you tether.'}
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-[color:var(--ink-mute)] shrink-0" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setActiveView('challenges')}
              className="w-full text-left px-4 py-3 flex items-center gap-3 min-w-0 hover:bg-[color:var(--sheet-2)]/50 transition-colors border-t border-[color:var(--rule)]"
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
                      {myChallenges.length}c · {myActiveDuels.length}d
                    </span>
                  )}
                </span>
                <span className="block text-[11px] text-[color:var(--ink-mute)] truncate">
                  {myActiveDuels[0]?.title ||
                    myChallenges[0]?.title ||
                    'Compete live against friends or open lobbies.'}
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-[color:var(--ink-mute)] shrink-0" aria-hidden="true" />
            </button>

            {badgeSummary && user && (
              <button
                type="button"
                onClick={() => setSelectedReaderUsername(user.username)}
                className="w-full text-left px-4 py-3 flex items-center gap-3 min-w-0 hover:bg-[color:var(--sheet-2)]/50 transition-colors border-t border-[color:var(--rule)]"
              >
                <Award className="w-4 h-4 text-signal-warn shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="text-[12.5px] font-semibold">{badgeSummary.rankTitle}</span>
                  <span className="block text-[11px] text-[color:var(--ink-mute)] truncate">
                    {badgeSummary.badges.filter((b) => b.unlocked).length}/
                    {badgeSummary.badges.length} badges · {badgeSummary.duelWins}W–
                    {badgeSummary.duelLosses}L
                  </span>
                </span>
                <ChevronRight className="w-4 h-4 text-[color:var(--ink-mute)] shrink-0" aria-hidden="true" />
              </button>
            )}
          </Panel>

          <Panel title="Shelf" bodyClassName="px-4 py-3">
            {books.length === 0 ? (
              <Empty
                title="No books yet"
                note="a shelf starts with one."
                action={
                  <button type="button" onClick={() => setAddBookModalOpen(true)} className="btn-ghost">
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Add a book
                  </button>
                }
              />
            ) : (
              <ul className="space-y-2.5">
                {books.slice(0, 4).map((book) => {
                  const pct = Math.min(
                    100,
                    Math.round((book.current_page / Math.max(1, book.page_count)) * 100)
                  );
                  return (
                    <li key={book.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedBookId(book.id)}
                        className="w-full text-left group min-w-0"
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-[12px] font-medium truncate group-hover:text-[color:var(--accent)]">
                            {book.title}
                          </span>
                          <span className="font-mono text-[9.5px] tnum text-[color:var(--ink-mute)] shrink-0">
                            {pct}%
                          </span>
                        </div>
                        <div className="mt-1 h-[3px] bg-[color:var(--sheet-2)]">
                          <div
                            className="h-full bg-[color:var(--accent)]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </button>
                    </li>
                  );
                })}
                <li className="pt-1">
                  <button
                    type="button"
                    onClick={() => setActiveView('library')}
                    className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[color:var(--accent)] inline-flex items-center gap-1"
                  >
                    The whole shelf <ArrowRight className="w-3 h-3" aria-hidden="true" />
                  </button>
                </li>
              </ul>
            )}
          </Panel>

          <section className="px-1">
            <div className="font-mono text-[9px] uppercase tracking-[0.18em] text-[color:var(--ink-mute)]">
              A note to self
            </div>
            <p className="hand mt-1 text-[20px] leading-snug">
              {todaySessions.length > 0
                ? 'one page more than yesterday is still the whole game.'
                : 'a session does not have to be long. it has to be true.'}
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
