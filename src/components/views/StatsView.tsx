'use client';

import React, { useMemo } from 'react';
import { format, isSameDay, startOfWeek, subDays, subWeeks } from 'date-fns';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useBooklit } from '@/context/BooklitContext';
import { BookGenre, GENRE_META } from '@/lib/types';
import { estimateUserGenreSpeed } from '@/lib/domain/speedModel';
import { PageHeader, Panel, StatStrip } from '@/components/ui/Spread';

const AXIS_TICK = { fontSize: 10, fill: 'var(--ink-mute)' } as const;
const WEEKS = 52;

/** Analytics: a year-in-pages heatmap and two bars, not a wall of gauges. */
export function StatsView() {
  const { books, sessions } = useBooklit();
  const booksById = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);
  const verifiedSessions = useMemo(
    () => sessions.filter((s) => s.verified && !s.strike_issued),
    [sessions]
  );

  const minutesByDay = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of sessions) {
      const key = format(new Date(s.ended_at), 'yyyy-MM-dd');
      map.set(key, (map.get(key) ?? 0) + s.actual_minutes);
    }
    return map;
  }, [sessions]);

  const maxDay = useMemo(
    () => Math.max(30, ...Array.from(minutesByDay.values())),
    [minutesByDay]
  );

  const heatmap = useMemo(() => {
    const thisWeek = startOfWeek(new Date(), { weekStartsOn: 1 });
    return Array.from({ length: WEEKS }, (_, w) => {
      const weekStart = subWeeks(thisWeek, WEEKS - 1 - w);
      return Array.from({ length: 7 }, (_, d) => {
        const date = subDays(weekStart, -d);
        const key = format(date, 'yyyy-MM-dd');
        const minutes = Math.round(minutesByDay.get(key) ?? 0);
        const level =
          minutes === 0 ? 0 : minutes < maxDay * 0.2 ? 1 : minutes < maxDay * 0.45 ? 2 : minutes < maxDay * 0.7 ? 3 : 4;
        return { date, minutes, level };
      });
    });
  }, [minutesByDay, maxDay]);

  const last14 = useMemo(() => {
    return Array.from({ length: 14 }, (_, i) => {
      const date = subDays(new Date(), 13 - i);
      const mins = Math.round(
        sessions
          .filter((s) => isSameDay(new Date(s.ended_at), date))
          .reduce((acc, s) => acc + s.actual_minutes, 0)
      );
      return { day: format(date, 'd'), minutes: mins };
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
      return { genre: GENRE_META[g].label.split(' ')[0], wpm: band.expectedWpm };
    });
  }, [books, verifiedSessions, booksById]);

  const totalMinutes = Math.round(sessions.reduce((acc, s) => acc + s.actual_minutes, 0));
  const totalPages = sessions.reduce((acc, s) => acc + Math.max(0, s.end_page - s.start_page), 0);
  const totalHours =
    Math.round((sessions.reduce((acc, s) => acc + s.actual_minutes, 0) / 60) * 10) / 10;
  const finishedBooks = books.filter((b) => b.status === 'finished').length;
  const activeDays = Array.from(minutesByDay.values()).filter((m) => m > 0).length;
  const bestDay = useMemo(() => {
    let best = { date: null as Date | null, minutes: 0 };
    for (const s of sessions) {
      const day = new Date(s.ended_at);
      day.setHours(0, 0, 0, 0);
      const key = format(day, 'yyyy-MM-dd');
      const total = minutesByDay.get(key) ?? 0;
      if (total > best.minutes) best = { date: day, minutes: Math.round(total) };
    }
    return best;
  }, [sessions, minutesByDay]);
  const perReadingDay = activeDays > 0 ? Math.round(totalMinutes / activeDays) : 0;

  return (
    <div className="space-y-6 min-w-0">
      <PageHeader
        folio="08"
        kicker="Running totals"
        title="Analytics"
        lede="One cell per day, one bar per week, one pace per genre — the reading year at a glance."
      />

      <StatStrip
        items={[
          { label: 'Hours read', value: `${totalHours}h` },
          { label: 'Pages read', value: totalPages.toLocaleString('en-US') },
          { label: 'Books finished', value: finishedBooks },
          { label: 'Days read', value: activeDays, hint: `of the last ${WEEKS * 7}` },
        ]}
      />

      <Panel
        title="The year in pages"
        aside={
          <div className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.1em] text-[color:var(--ink-mute)]">
            less
            {[0, 1, 2, 3, 4].map((l) => (
              <span
                key={l}
                className="w-2.5 h-2.5 border border-[color:var(--rule)]"
                style={{
                  backgroundColor:
                    l === 0
                      ? 'var(--sheet-2)'
                      : `color-mix(in srgb, var(--accent) ${l * 22}%, var(--sheet))`,
                }}
                aria-hidden="true"
              />
            ))}
            more
          </div>
        }
        bodyClassName="px-4 sm:px-5 py-4"
      >
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-8 overflow-x-auto">
            <div className="flex items-start gap-2 min-w-max">
              <div className="grid grid-rows-7 gap-[4px] pt-0 font-mono text-[8px] text-[color:var(--ink-mute)]">
                {['M', '', 'W', '', 'F', '', 'S'].map((d, i) => (
                  <span key={i} className="h-[13px] leading-[13px] w-3 text-right">
                    {d}
                  </span>
                ))}
              </div>
              <div className="flex gap-[4px]">
                {heatmap.map((week, wi) => (
                  <div key={wi} className="grid grid-rows-7 gap-[4px]">
                    {week.map((day, di) => (
                      <span
                        key={day.date.toISOString()}
                        title={`${format(day.date, 'EEE d MMM')} — ${day.minutes} min`}
                        className="w-[13px] h-[13px] border border-[color:var(--rule)]/70 ink-in"
                        style={{
                          backgroundColor:
                            day.level === 0
                              ? 'var(--sheet-2)'
                              : `color-mix(in srgb, var(--accent) ${day.level * 22}%, var(--sheet))`,
                          animationDelay: `${wi * 12 + di * 2}ms`,
                        }}
                      />
                    ))}
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-2 ml-5 font-mono text-[8.5px] uppercase tracking-[0.1em] text-[color:var(--ink-mute)] flex justify-between max-w-[560px]">
              <span>{format(subWeeks(new Date(), WEEKS - 1), 'MMM yyyy')}</span>
              <span>{format(new Date(), 'MMM yyyy')}</span>
            </div>
          </div>

          <dl className="xl:col-span-4 xl:border-l xl:border-[color:var(--rule)] xl:pl-6">
            <div className="ledger-row">
              <dt className="text-[11px] text-[color:var(--ink-soft)]">Best day</dt>
              <dd className="leader" aria-hidden="true" />
              <dd className="font-mono tnum text-[11.5px] font-semibold">
                {bestDay.date ? `${format(bestDay.date, 'd MMM')} · ${bestDay.minutes}m` : '—'}
              </dd>
            </div>
            <div className="ledger-row">
              <dt className="text-[11px] text-[color:var(--ink-soft)]">Average on a reading day</dt>
              <dd className="leader" aria-hidden="true" />
              <dd className="font-mono tnum text-[11.5px] font-semibold">
                {perReadingDay ? `${perReadingDay}m` : '—'}
              </dd>
            </div>
            <div className="ledger-row">
              <dt className="text-[11px] text-[color:var(--ink-soft)]">Days read</dt>
              <dd className="leader" aria-hidden="true" />
              <dd className="font-mono tnum text-[11.5px] font-semibold">
                {activeDays} / {WEEKS * 7}
              </dd>
            </div>
          </dl>
        </div>
      </Panel>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 min-w-0">
        <Panel title="Last 14 days · minutes" className="lg:col-span-7" bodyClassName="px-4 py-4">
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={last14} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
                <XAxis
                  dataKey="day"
                  tick={AXIS_TICK}
                  axisLine={{ stroke: 'var(--rule-strong)' }}
                  tickLine={false}
                />
                <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} width={30} />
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
                <Bar dataKey="minutes" fill="var(--accent)" radius={0} maxBarSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="Pace by genre · wpm" className="lg:col-span-5" bodyClassName="px-4 py-4">
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={genreSpeeds}
                layout="vertical"
                margin={{ top: 4, right: 12, bottom: 0, left: 2 }}
              >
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
                  width={72}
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
                <Bar dataKey="wpm" fill="var(--accent)" radius={0} maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>
    </div>
  );
}
