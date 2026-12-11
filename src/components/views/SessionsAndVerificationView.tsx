'use client';

import React, { useMemo } from 'react';
import { addDays, format } from 'date-fns';
import { AlertTriangle, CheckCircle2, Play, ShieldCheck } from 'lucide-react';
import { useBooklit } from '@/context/BooklitContext';
import { formatMinutesHuman } from '@/lib/domain/speedModel';
import { normalizeTrustScore } from '@/lib/domain/trust';
import { Empty, PageHeader, Panel, StatStrip } from '@/components/ui/Spread';

/** The verified record: every session as a line in the ledger. */
export function SessionsAndVerificationView() {
  const { books, sessions, openSessionFlow } = useBooklit();
  const booksById = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);

  const activeStrikes = useMemo(
    () => sessions.filter((s) => s.strike_issued && !s.strike_cured_at),
    [sessions]
  );

  const avgTrust = useMemo(() => {
    if (sessions.length === 0) return 1000;
    return Math.round(
      sessions.reduce((acc, s) => acc + normalizeTrustScore(s.trust_score, s.trust_scale), 0) /
        sessions.length
    );
  }, [sessions]);

  const verifiedCount = useMemo(() => sessions.filter((s) => s.verified).length, [sessions]);
  const totalMinutes = useMemo(
    () => Math.round(sessions.reduce((acc, s) => acc + s.actual_minutes, 0)),
    [sessions]
  );

  return (
    <div className="space-y-6 min-w-0">
      <PageHeader
        folio="07"
        kicker="The verified record"
        title="Sessions & Honesty"
        lede="Every session leaves a line here: pages, minutes, pace and what the scan could prove."
        actions={
          <button type="button" onClick={() => openSessionFlow()} className="btn-ink">
            <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
            New session
          </button>
        }
      />

      <StatStrip
        items={[
          { label: 'Honest rate', value: avgTrust, hint: 'of 1000', accent: true },
          { label: 'Verified', value: `${verifiedCount}/${sessions.length}` },
          { label: 'Time logged', value: `${totalMinutes}m` },
          { label: 'Open strikes', value: activeStrikes.length },
        ]}
      />

      {activeStrikes.map((st) => {
        const bk = booksById.get(st.book_id);
        const deadline = addDays(new Date(st.ended_at), 7);
        return (
          <div
            key={st.id}
            className="border-l-2 border-signal-warn bg-signal-warn/[0.06] px-4 py-3 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <AlertTriangle className="w-4 h-4 text-signal-warn shrink-0" aria-hidden="true" />
              <div className="text-xs min-w-0">
                <div className="font-semibold truncate">
                  Curable strike · {bk?.title ?? 'Book'}
                </div>
                <p className="text-[color:var(--ink-soft)]">
                  Complete a 10-minute live-scanned session before {format(deadline, 'MMM d')}.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => openSessionFlow(st.book_id, st.id)}
              className="btn-ghost !border-signal-warn !text-signal-warn shrink-0"
            >
              Cure now
            </button>
          </div>
        );
      })}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-9 min-w-0">
          {sessions.length === 0 ? (
            <Empty
              icon={<ShieldCheck className="w-6 h-6" aria-hidden="true" />}
              title="No sessions yet"
              note="the first verified line is the one that starts the streak."
              action={
                <button type="button" onClick={() => openSessionFlow()} className="btn-ink">
                  Start a session
                </button>
              }
            />
          ) : (
            <div className="card-paper overflow-hidden">
              <div className="hidden md:grid grid-cols-[86px_minmax(0,1fr)_64px_64px_62px_72px] items-center gap-3 px-4 py-2.5 border-b border-[color:var(--rule-strong)] font-mono text-[9px] uppercase tracking-[0.14em] text-[color:var(--ink-mute)]">
                <span>Date</span>
                <span>Book</span>
                <span className="text-right">Pages</span>
                <span className="text-right">Min</span>
                <span className="text-right">Wpm</span>
                <span className="text-right">Trust</span>
              </div>
              <ul className="divide-y divide-[color:var(--rule)]">
                {sessions
                  .slice()
                  .reverse()
                  .map((s) => {
                    const bk = booksById.get(s.book_id);
                    const pagesRead = Math.max(0, s.end_page - s.start_page);
                    return (
                      <li
                        key={s.id}
                        className="grid grid-cols-1 md:grid-cols-[86px_minmax(0,1fr)_64px_64px_62px_72px] md:items-center gap-x-3 gap-y-1.5 px-4 py-3 hover:bg-[color:var(--sheet-2)]/40 transition-colors"
                      >
                        <span className="font-mono tnum text-[10.5px] text-[color:var(--ink-mute)] whitespace-nowrap">
                          {format(new Date(s.ended_at), 'd MMM · HH:mm')}
                        </span>
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => bk?.id && openSessionFlow(bk.id)}
                            className="block max-w-full truncate text-left text-[12.5px] font-medium hover:text-[color:var(--accent)]"
                          >
                            {bk?.title ?? 'Book'}
                          </button>
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                            {s.challenge_eligible && (
                              <span className="chip-accent">Challenge seal</span>
                            )}
                            {s.flags_json.slice(0, 2).map((f, idx) => (
                              <span
                                key={idx}
                                className="font-mono text-[9px] uppercase tracking-[0.04em] text-[color:var(--ink-mute)]"
                              >
                                {f.label}
                              </span>
                            ))}
                          </div>
                        </div>
                        <span className="font-mono tnum text-[11px] md:text-right text-[color:var(--ink-soft)]">
                          <span className="md:hidden text-[9px] uppercase text-[color:var(--ink-mute)] mr-1">
                            Pages
                          </span>
                          {pagesRead}
                        </span>
                        <span className="font-mono tnum text-[11px] md:text-right text-[color:var(--ink-soft)]">
                          <span className="md:hidden text-[9px] uppercase text-[color:var(--ink-mute)] mr-1">
                            Min
                          </span>
                          {formatMinutesHuman(s.actual_minutes)}
                        </span>
                        <span className="font-mono tnum text-[11px] md:text-right text-[color:var(--ink-mute)]">
                          <span className="md:hidden text-[9px] uppercase mr-1 text-[color:var(--ink-mute)]">
                            Wpm
                          </span>
                          {s.wpm_observed}
                        </span>
                        <span className="md:text-right">
                          <span
                            className={`inline-flex items-center gap-1 font-mono tnum text-[10px] px-1.5 py-0.5 border ${
                              s.verified
                                ? 'border-[color:var(--accent)]/35 text-[color:var(--accent)] bg-[color:var(--accent-soft)]/50'
                                : 'border-[color:var(--rule)] text-[color:var(--ink-mute)]'
                            }`}
                          >
                            {s.verified && <CheckCircle2 className="w-2.5 h-2.5" aria-hidden="true" />}
                            {normalizeTrustScore(s.trust_score, s.trust_scale)}
                          </span>
                        </span>
                      </li>
                    );
                  })}
              </ul>
            </div>
          )}
        </div>

        <aside className="lg:col-span-3 space-y-6 min-w-0">
          <Panel title="How a session earns trust" bodyClassName="px-4 py-3">
            <ol className="space-y-3">
              {[
                ['Page evidence', 'Start and end pages are scanned live.'],
                ['Pace', 'Words per minute are checked against your genre band.'],
                ['Voice', 'A random passage is read aloud and matched.'],
              ].map(([title, body], i) => (
                <li key={title} className="flex gap-2.5">
                  <span className="font-mono text-[9.5px] text-[color:var(--accent)] mt-0.5">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <div>
                    <div className="text-[11.5px] font-semibold">{title}</div>
                    <p className="text-[10.5px] leading-snug text-[color:var(--ink-mute)]">{body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </Panel>
          <Panel title="What a strike means" bodyClassName="px-4 py-3">
            <p className="text-[11px] leading-relaxed text-[color:var(--ink-soft)]">
              A session that fails independent evidence is marked, not deleted. A verified
              10-minute session within seven days cures it, so one bad line never ends a streak.
            </p>
          </Panel>
        </aside>
      </div>
    </div>
  );
}
