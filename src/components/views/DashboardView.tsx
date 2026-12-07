'use client';

import { JourneyLine, StreakShelf } from '@/components/StreakShelf';

import React, { useMemo } from 'react';
import { format, isSameDay } from 'date-fns';
import {
  AlertTriangle,
  Award,
  BookOpen,
  ChevronRight,
  Clock,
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

  const todayMinutes = useMemo(() => {
    const now = new Date();
    return Math.round(
      sessions
        .filter((s) => isSameDay(new Date(s.ended_at), now))
        .reduce((acc, s) => acc + s.actual_minutes, 0)
    );
  }, [sessions]);

  const activeStrikes = useMemo(
    () => sessions.filter((s) => s.strike_issued && !s.strike_cured_at),
    [sessions]
  );

  // The same function the server uses for every public profile, so the number
  // under your own name matches the one other readers see.
  const honesty = useMemo(
    () => computeReaderHonesty({ sessions, strikeCount: user?.strike_count ?? 0 }),
    [sessions, user?.strike_count]
  );
  const avgTrust = honesty.score;

  const primaryPred = useMemo(() => {
    if (!primaryReading) return null;
    return predictBookFinish(primaryReading, verifiedSessions, booksById);
  }, [primaryReading, verifiedSessions, booksById]);

  const dailyGoal =
    user?.reading_goal_type === 'minutes_day' ? user.reading_goal_target : 30;
  const dailyPct = Math.min(100, Math.round((todayMinutes / Math.max(5, dailyGoal)) * 100));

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

  // The habit engine counts verified work only, here and on the phone. A session
  // that drew a strike does not count toward a title.
  const verifiedSessionCount = verifiedSessions.length;
  const booksFinished = useMemo(() => books.filter((b) => b.status === 'finished').length, [books]);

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
      : `${Math.max(0, dailyGoal - todayMinutes)}m left to close today’s page.`
    : 'pick up a book and start the clock.';

  return (
    <div className="space-y-5 pb-20 min-w-0">
      {/* Today's page — the date is the spine of this screen */}
      <div className="flex items-end justify-between gap-3 min-w-0">
        <div className="min-w-0">
          <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[color:var(--ink-mute)]">
            {format(today, 'EEEE d MMMM')}
          </div>
          <h1 className="font-display text-2xl sm:text-[28px] font-semibold tracking-[-0.02em] leading-tight mt-1 truncate">
            {(() => {
              const first = user?.display_name?.split(' ')[0];
              if (!first) return 'Your reading day.';
              const hour = today.getHours();
              const greeting = hour < 12 ? 'Morning' : hour < 18 ? 'Afternoon' : 'Evening';
              return `${greeting}, ${first}.`;
            })()}
          </h1>
          <p className="hand text-base text-[color:var(--ink-soft)] leading-snug mt-0.5">
            {handNote}
          </p>
        </div>
        <div className="stamp shrink-0 hidden sm:inline-flex">
          <ShieldCheck className="w-3 h-3" />
          {avgTrust}/1000 honest
        </div>
      </div>

      {/* Strike Cure Banner */}
      {activeStrikes.length > 0 && (
        <div className="rounded-2xl border border-signal-warn/35 bg-signal-warn/[0.07] p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertTriangle className="w-4 h-4 text-signal-warn shrink-0" />
            <div className="text-xs min-w-0">
              <span className="font-semibold">
                {activeStrikes.length} Curable Strike{activeStrikes.length > 1 ? 's' : ''}
              </span>
              <span className="text-[color:var(--ink-soft)] ml-1.5">
                Complete a ≥10m live-scanned session within 7 days to clear.
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => openSessionFlow(activeStrikes[0].book_id, activeStrikes[0].id)}
            className="btn-ink !py-1.5 !px-3 !text-xs shrink-0 !bg-signal-warn !shadow-[0_2px_0_#8a5a15]"
          >
            Cure Strike
          </button>
        </div>
      )}

      {/* Top Row: Active Book + Daily Goal */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 card-paper p-5 sm:p-6 min-w-0">
          {primaryReading ? (
            <div className="flex flex-col sm:flex-row gap-5 items-start sm:items-center min-w-0">
              <button
                type="button"
                onClick={() => setSelectedBookId(primaryReading.id)}
                className="relative w-20 h-28 rounded-[10px] shrink-0 flex items-end p-3 pl-4 text-left text-[color:var(--paper)] shadow-paper overflow-hidden"
                style={{ backgroundColor: 'var(--accent-deep)' }}
              >
                <span className="absolute inset-y-0 left-0 w-[3px] bg-black/25" />
                <span className="absolute inset-y-0 left-[3px] w-px bg-white/12" />
                <span className="font-display text-[11px] font-semibold line-clamp-3 leading-tight">
                  {primaryReading.title}
                </span>
              </button>

              <div className="flex-1 min-w-0 space-y-2.5 w-full">
                <div className="flex items-center gap-2 text-xs">
                  <span className="chip-accent !tracking-[0.08em] !uppercase">Reading now</span>
                  <span className="text-[color:var(--ink-mute)] truncate">
                    {GENRE_META[primaryReading.genre[0]]?.label}
                  </span>
                </div>

                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => setSelectedBookId(primaryReading.id)}
                    className="font-display text-xl sm:text-[22px] font-semibold tracking-[-0.015em] text-left hover:text-[color:var(--accent)] transition truncate block max-w-full"
                  >
                    {primaryReading.title}
                  </button>
                  <p className="text-xs text-[color:var(--ink-mute)] truncate italic">
                    {primaryReading.author}
                  </p>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-[color:var(--ink-soft)] font-mono tabular-nums">
                      p.{primaryReading.current_page} / {primaryReading.page_count}
                    </span>
                    {primaryPred && (
                      <span className="text-[color:var(--accent)] font-medium">
                        {primaryPred.formattedExpected} left
                      </span>
                    )}
                  </div>
                  <div className="h-[6px] rounded-full bg-[color:var(--surface-2)] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        backgroundColor: 'var(--accent)',
                        width: `${Math.min(
                          100,
                          Math.round(
                            (primaryReading.current_page / Math.max(1, primaryReading.page_count)) *
                              100
                          )
                        )}%`,
                      }}
                    />
                  </div>
                </div>

                <div className="pt-1 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => openSessionFlow(primaryReading.id)}
                    className="btn-ink !py-2 !px-3.5 !text-xs"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    {activeDraft ? 'Resume timer' : 'Start verified session'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedBookId(primaryReading.id)}
                    className="btn-ghost"
                  >
                    Details
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="py-7 text-center space-y-3">
              <div className="w-11 h-11 rounded-xl bg-[color:var(--accent-soft)] text-[color:var(--accent-deep)] dark:text-[color:var(--accent)] flex items-center justify-center mx-auto">
                <BookOpen className="w-5 h-5" />
              </div>
              <div className="space-y-1.5">
                <h2 className="font-display text-lg font-semibold tracking-tight">
                  The first page is blank
                </h2>
                <p className="hand text-base text-[color:var(--ink-soft)] max-w-[18rem] mx-auto leading-snug">
                  add the book in your hands and we’ll keep the pace honest.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddBookModalOpen(true)}
                className="btn-ink !text-xs"
              >
                <Plus className="w-4 h-4" />
                Add your first book
              </button>
            </div>
          )}
        </div>

        {/* Daily Goal & Trust Card */}
        <div className="lg:col-span-4 card-paper p-5 flex flex-col justify-between gap-4 min-w-0">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.14em] text-[color:var(--ink-mute)] font-semibold">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" /> Today’s goal
              </span>
              <span className="font-mono tabular-nums normal-case tracking-normal">
                {todayMinutes} / {dailyGoal} min
              </span>
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="font-display text-[34px] leading-none font-semibold tracking-[-0.03em] tabular-nums">
                {dailyPct}
              </span>
              <span className="text-xs text-[color:var(--ink-mute)]">% of the day’s page</span>
            </div>
            <div className="h-[6px] rounded-full bg-[color:var(--surface-2)] overflow-hidden">
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${dailyPct}%`, backgroundColor: 'var(--accent)' }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-3 border-t border-[color:var(--line)]">
            <div className="p-2.5 min-w-0">
              <JourneyLine verifiedSessions={verifiedSessionCount} booksFinished={booksFinished} />
            </div>
            <div className="p-2.5 border-l border-[color:var(--line)] pl-3">
              <div className="text-[10px] uppercase tracking-[0.12em] text-[color:var(--ink-mute)] font-semibold flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" /> Honest
              </div>
              <div className="font-display text-lg font-semibold mt-0.5 tabular-nums">
                {avgTrust}
                <span className="text-[11px] text-[color:var(--ink-mute)]">/1000</span>
              </div>
              {honesty.strikePenalty > 0 && (
                <div className="text-[10px] text-signal-warn tabular-nums">
                  −{honesty.strikePenalty} for {user?.strike_count} strike
                  {(user?.strike_count ?? 0) === 1 ? '' : 's'}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* The streak, as a shelf rather than a number */}
      <div className="card-paper p-3.5">
        <div className="flex items-baseline justify-between gap-2 mb-1">
          <span className="text-[10px] uppercase tracking-[0.12em] font-semibold text-[color:var(--ink-mute)]">
            Your shelf · {user?.streak_count ?? 0} {user?.streak_count === 1 ? 'day' : 'days'}
          </span>
          <span className="text-[10px] text-[color:var(--ink-mute)]">verified days only</span>
        </div>
        <StreakShelf streakDays={user?.streak_count ?? 0} />
      </div>

      {/* Social strip: newest verified activity from the readers you tether */}
      <button
        type="button"
        onClick={() => setActiveView('social')}
        className="w-full text-left card-paper p-3.5 flex items-center gap-3 min-w-0 hover:shadow-paper-lift transition"
      >
        <div className="w-9 h-9 rounded-xl bg-[color:var(--accent-soft)] text-[color:var(--accent-deep)] dark:text-[color:var(--accent)] flex items-center justify-center shrink-0">
          <Users className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-semibold">Feed & readers</span>
            <span className="chip-accent">
              {readers.length} reader{readers.length === 1 ? '' : 's'}
            </span>
          </div>
          <p className="text-[11px] text-[color:var(--ink-mute)] truncate">
            {activityFeed[0]
              ? `@${activityFeed[0].actorUsername} ${activityFeed[0].summary}`
              : 'Verified sessions and duels from your tethers appear here.'}
          </p>
        </div>
        <ChevronRight className="w-4 h-4 text-[color:var(--ink-mute)] shrink-0" />
      </button>

      {/* Active Challenges, 1v1 Duels & Rank Strip */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <div className="card-paper p-4 flex items-center justify-between gap-3 min-w-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-xl bg-[color:var(--accent-soft)] text-[color:var(--accent-deep)] dark:text-[color:var(--accent)] shrink-0">
              {myActiveDuels.length > 0 ? (
                <Swords className="w-4 h-4" />
              ) : (
                <Trophy className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold truncate">
                {myActiveDuels.length > 0 || myChallenges.length > 0
                  ? `${myChallenges.length} Challenge(s) · ${myActiveDuels.length} Active 1v1`
                  : 'Challenges & 1v1 Reading Duels'}
              </div>
              <p className="text-[11px] text-[color:var(--ink-mute)] truncate">
                {myActiveDuels[0]?.title ||
                  myChallenges[0]?.title ||
                  'Compete live against friends or open lobbies.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setActiveView('challenges')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[color:var(--accent)] shrink-0"
          >
            Arena <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {badgeSummary && user && (
          <div className="card-paper p-4 flex items-center justify-between gap-3 min-w-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-2 rounded-xl bg-[color:var(--surface-2)] text-signal-warn shrink-0">
                <Award className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate">
                  {badgeSummary.rankTitle} ·{' '}
                  {badgeSummary.badges.filter((b) => b.unlocked).length}/
                  {badgeSummary.badges.length} Badges
                </div>
                <p className="text-[11px] text-[color:var(--ink-mute)] truncate">
                  @{user.username} · {badgeSummary.duelWins}W–{badgeSummary.duelLosses}L Duels
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSelectedReaderUsername(user.username)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[color:var(--accent)] shrink-0"
            >
              Profile <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Recent Sessions */}
      <div className="card-paper p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[color:var(--ink-mute)]">
            The log
          </h3>
          {sessions.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveView('sessions')}
              className="text-xs font-semibold text-[color:var(--accent)]"
            >
              All sessions
            </button>
          )}
        </div>

        {sessions.length === 0 ? (
          <p className="hand text-base text-[color:var(--ink-soft)] py-3 text-center">
            nothing logged yet — the first entry is always the hardest.
          </p>
        ) : (
          <div className="divide-y divide-[color:var(--line)]">
            {sessions.slice(0, 4).map((s) => {
              const bk = booksById.get(s.book_id);
              return (
                <div
                  key={s.id}
                  className="py-2.5 flex items-center justify-between gap-3 text-xs min-w-0"
                >
                  <div className="min-w-0">
                    <div className="font-medium truncate">{bk?.title ?? 'Book'}</div>
                    <div className="text-[11px] text-[color:var(--ink-mute)] tabular-nums">
                      {format(new Date(s.ended_at), 'MMM d')} · p.{s.start_page}→{s.end_page} ·{' '}
                      {Math.round(s.actual_minutes)}m
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md font-mono text-[11px] shrink-0 tabular-nums ${
                      s.verified
                        ? 'bg-[color:var(--accent-soft)] text-[color:var(--accent-deep)] dark:text-[color:var(--accent)]'
                        : 'bg-[color:var(--surface-2)] text-[color:var(--ink-mute)]'
                    }`}
                  >
                    {normalizeTrustScore(s.trust_score, s.trust_scale)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
