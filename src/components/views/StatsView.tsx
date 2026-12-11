'use client';

import React, { useMemo } from 'react';
import { format, isSameDay, subDays } from 'date-fns';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useBooklit } from '@/context/BooklitContext';
import { BookGenre, GENRE_META } from '@/lib/types';
import { estimateUserGenreSpeed } from '@/lib/domain/speedModel';

const AXIS_TICK = { fontSize: 10, fill: 'var(--ink-mute)' } as const;

/** Analytics: the ledger's running totals, plotted as bars, not gauges. */
export function StatsView() {
  const { books, sessions } = useBooklit();
  const booksById = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);
  const verifiedSessions = useMemo(
    () => sessions.filter((s) => s.verified && !s.strike_issued),
    [sessions]
  );

  const last7Days = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const date = subDays(new Date(), 6 - i);
      const mins = Math.round(
        sessions
          .filter((s) => isSameDay(new Date(s.ended_at), date))
          .reduce((acc, s) => acc + s.actual_minutes, 0)
      );
      return { day: format(date, 'EEE'), minutes: mins };
    });
  }, [sessions]);

  const genreSpeeds = useMemo(() => {
    const activeGenres = new Set<BookGenre>();
    books.forEach((b) => b.genre.forEach((g) => activeGenres.add(g)));
    const list =
      activeGenres.size > 0
        ? Array.from(activeGenres)
        : (['literary_fiction', 'fiction', 'general_nonfiction', 'technical'] as BookGenre[]);
    return list.slice(0, 5).map((g) => {
      const band = estimateUserGenreSpeed(g, verifiedSessions, booksById);
      return {
        genre: GENRE_META[g].label.split(' ')[0],
        wpm: band.expectedWpm,
      };
    });
  }, [books, verifiedSessions, booksById]);

  const totalPages = useMemo(
    () => sessions.reduce((acc, s) => acc + Math.max(0, s.end_page - s.start_page), 0),
    [sessions]
  );
  const totalHours = useMemo(
    () => Math.round((sessions.reduce((acc, s) => acc + s.actual_minutes, 0) / 60) * 10) / 10,
    [sessions]
  );
  const finishedBooks = useMemo(() => books.filter((b) => b.status === 'finished').length, [books]);

  const stats = [
    { label: 'Hours read', value: `${totalHours}h` },
    { label: 'Pages read', value: totalPages.toLocaleString('en-US') },
    { label: 'Books finished', value: finishedBooks },
    { label: 'Verified sessions', value: verifiedSessions.length, accent: true },
  ];

  return (
    <div className="space-y-5 pb-20 min-w-0">
      <header className="pb-4 border-b border-[color:var(--rule-strong)]">
        <div className="kicker">
          <span>Running totals</span>
        </div>
        <h1 className="page-title mt-1.5">Analytics</h1>
        <p className="page-lede mt-1">Reading volume and genre-calibrated pace.</p>
      </header>

      <dl className="grid grid-cols-2 sm:grid-cols-4 border border-[color:var(--rule)] bg-[color:var(--sheet)] rounded-[6px] divide-x divide-[color:var(--rule)] shadow-paper">
        {stats.map((stat) => (
          <div key={stat.label} className="px-4 py-3.5 min-w-0">
            <dt className="font-mono text-[9px] uppercase tracking-[0.14em] text-[color:var(--ink-mute)] truncate">
              {stat.label}
            </dt>
            <dd
              className={`mt-1 font-display text-[26px] font-semibold leading-none tnum ${
                stat.accent ? 'text-[color:var(--accent)]' : ''
              }`}
            >
              {stat.value}
            </dd>
          </div>
        ))}
      </dl>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="card-paper p-5 min-w-0" aria-labelledby="last7-heading">
          <div className="ledger-head">
            <h2
              id="last7-heading"
              className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.18em] text-[color:var(--ink-mute)]"
            >
              Last 7 days · minutes
            </h2>
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={last7Days} margin={{ top: 4, right: 4, bottom: 0, left: -12 }}>
                <XAxis
                  dataKey="day"
                  tick={AXIS_TICK}
                  axisLine={{ stroke: 'var(--rule-strong)' }}
                  tickLine={false}
                />
                <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} width={34} />
                <Tooltip
                  cursor={{ fill: 'color-mix(in srgb, var(--accent) 8%, transparent)' }}
                  contentStyle={{
                    background: 'var(--sheet)',
                    border: '1px solid var(--rule-strong)',
                    borderRadius: 4,
                    fontSize: 11,
                    color: 'var(--ink)',
                  }}
                />
                <Bar dataKey="minutes" fill="var(--accent)" radius={0} maxBarSize={26} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          {sessions.length === 0 && (
            <p className="hand text-[18px] text-center pt-1">nothing to plot yet.</p>
          )}
        </section>

        <section className="card-paper p-5 min-w-0" aria-labelledby="speed-heading">
          <div className="ledger-head">
            <h2
              id="speed-heading"
              className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.18em] text-[color:var(--ink-mute)]"
            >
              Pace by genre · wpm
            </h2>
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={genreSpeeds} layout="vertical" margin={{ top: 4, right: 12, bottom: 0, left: 4 }}>
                <XAxis
                  type="number"
                  tick={AXIS_TICK}
                  axisLine={{ stroke: 'var(--rule-strong)' }}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="genre"
                  tick={AXIS_TICK}
                  axisLine={false}
                  tickLine={false}
                  width={76}
                />
                <Tooltip
                  cursor={{ fill: 'color-mix(in srgb, var(--accent) 8%, transparent)' }}
                  contentStyle={{
                    background: 'var(--sheet)',
                    border: '1px solid var(--rule-strong)',
                    borderRadius: 4,
                    fontSize: 11,
                    color: 'var(--ink)',
                  }}
                />
                <Bar dataKey="wpm" fill="var(--accent)" radius={0} maxBarSize={20} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[color:var(--ink-mute)] text-center">
            estimated from your verified sessions
          </p>
        </section>
      </div>
    </div>
  );
}
