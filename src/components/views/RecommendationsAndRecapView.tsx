'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { subDays } from 'date-fns';
import { Check, Copy, Layers, Plus, Sparkles } from 'lucide-react';
import { useBooklit } from '@/context/BooklitContext';
import { generateBookRecommendations } from '@/lib/domain/recommendationEngine';
import { isGuestUserId } from '@/lib/guest';
import { DiscoveredBook, fetchDiscovery } from '@/lib/discoveryClient';
import { PageHeader, Panel } from '@/components/ui/Spread';

export function RecommendationsAndRecapView() {
  const { user, books, sessions, addBook, addTbrItem, notify } = useBooklit();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [shelfPicks, setShelfPicks] = useState<DiscoveredBook[]>([]);
  const [savingPick, setSavingPick] = useState<string | null>(null);

  // The server ranks the whole catalogue against this reader's taste vector;
  // the local engine above only knows what is already on the shelf.
  useEffect(() => {
    // The matcher ranks against a signed-in shelf; a guest has no account to
    // match with, and asking would only log a 400 on a screen that looks fine.
    if (!user || isGuestUserId(user.id)) return;
    let alive = true;
    fetchDiscovery(6).then((result) => {
      if (alive && result) setShelfPicks(result.books);
    });
    return () => {
      alive = false;
    };
  }, [user]);

  const recs = useMemo(() => {
    if (!user) return [];
    return generateBookRecommendations({ user, userBooks: books, sessions });
  }, [user, books, sessions]);

  const recapCards = useMemo(() => {
    const buildRecap = (days: number, label: string, id: string) => {
      const cutoff = subDays(new Date(), days).getTime();
      const recent = sessions.filter((s) => new Date(s.ended_at).getTime() >= cutoff);
      const mins = Math.round(recent.reduce((acc, s) => acc + s.actual_minutes, 0));
      const pages = recent.reduce((acc, s) => acc + Math.max(0, s.end_page - s.start_page), 0);
      const verified = recent.filter((s) => s.verified).length;
      const ratio = recent.length > 0 ? Math.round((verified / recent.length) * 100) : 100;
      return { id, label, mins, pages, ratio, sessionsCount: recent.length };
    };
    return [buildRecap(7, 'Weekly Recap', 'weekly'), buildRecap(30, 'Monthly Recap', 'monthly')];
  }, [sessions]);

  if (!user) return null;

  const copySummary = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {}
  };

  return (
    <div className="space-y-8 min-w-0">
      <PageHeader
        folio="09"
        kicker="Next reads · recaps"
        title="Discover"
        lede="Recap cards you can share, and books matched to how you actually read — not what is trending."
      />

      {/* Recaps */}
      <section aria-labelledby="recaps-heading">
        <div className="ledger-head">
          <h2
            id="recaps-heading"
            className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-[color:var(--ink-mute)]"
          >
            Your recaps
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {recapCards.map((rc) => {
            const shareText = `${user.display_name}’s ${rc.label} on Booklit — ${rc.mins} mins · ${rc.pages} pages (${rc.ratio}% verified).`;
            return (
              <article key={rc.id} className="card-paper p-5 sm:p-6 relative overflow-hidden">
                <div className="flex items-baseline justify-between gap-3">
                  <div>
                    <div className="font-mono text-[9px] uppercase tracking-[0.16em] text-[color:var(--ink-mute)]">
                      {rc.label}
                    </div>
                    <div className="mt-1 flex items-baseline gap-1.5">
                      <span className="font-display text-[42px] font-semibold leading-none tnum">
                        {rc.mins}
                      </span>
                      <span className="text-[11px] text-[color:var(--ink-mute)]">minutes</span>
                    </div>
                  </div>
                  <span
                    className="stamp"
                    style={{ transform: 'rotate(1.4deg)' }}
                    title={`${rc.ratio}% of sessions verified`}
                  >
                    {rc.ratio}% honest
                  </span>
                </div>

                <dl className="mt-4 pt-2 border-t border-[color:var(--rule)]">
                  <div className="ledger-row">
                    <dt className="text-[11px] text-[color:var(--ink-soft)]">Pages turned</dt>
                    <dd className="leader" aria-hidden="true" />
                    <dd className="font-mono tnum text-[12px] font-semibold">{rc.pages}</dd>
                  </div>
                  <div className="ledger-row">
                    <dt className="text-[11px] text-[color:var(--ink-soft)]">Verified sessions</dt>
                    <dd className="leader" aria-hidden="true" />
                    <dd className="font-mono tnum text-[12px] font-semibold">
                      {rc.sessionsCount}
                    </dd>
                  </div>
                </dl>

                <button
                  type="button"
                  onClick={() => copySummary(rc.id, shareText)}
                  className="mt-3 inline-flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.12em] text-[color:var(--accent)] hover:underline"
                >
                  {copiedId === rc.id ? (
                    <Check className="w-3 h-3" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3 h-3" aria-hidden="true" />
                  )}
                  {copiedId === rc.id ? 'Copied' : 'Copy share text'}
                </button>
              </article>
            );
          })}
        </div>
      </section>

      {/* Recommendations */}
      <section aria-labelledby="recs-heading">
        <div className="ledger-head">
          <h2
            id="recs-heading"
            className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-[color:var(--ink-mute)] flex items-center gap-1.5"
          >
            <Sparkles className="w-3 h-3" aria-hidden="true" />
            Matched to your shelf
          </h2>
        </div>

        {recs.length === 0 ? (
          <p className="hand text-[19px] text-[color:var(--ink-soft)]">
            add a book or two and the matcher has something to work with.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {recs.slice(0, 6).map((rec) => (
              <article
                key={rec.seed.catalogId}
                className="card-paper flex flex-col min-w-0 overflow-hidden"
              >
                <div className="flex gap-3 p-4 min-w-0">
                  <div
                    className="w-[34px] h-[48px] shrink-0 flex items-end p-1 pl-1.5"
                    style={{ backgroundColor: rec.seed.cover_color || 'var(--accent-deep)' }}
                    aria-hidden="true"
                  >
                    <span className="font-display text-[6px] font-semibold leading-tight text-[color:var(--paper)] line-clamp-4">
                      {rec.seed.title}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-display text-[15px] font-semibold leading-tight line-clamp-2">
                        {rec.seed.title}
                      </h3>
                      <span className="font-mono text-[10px] tnum text-[color:var(--accent)] shrink-0 pt-0.5">
                        {rec.score}%
                      </span>
                    </div>
                    <p className="text-[10.5px] text-[color:var(--ink-mute)] truncate mt-0.5">
                      {rec.seed.author} · {rec.seed.page_count}p
                    </p>
                  </div>
                </div>
                <p className="px-4 text-[11px] text-[color:var(--ink-soft)] leading-snug line-clamp-2 flex-1">
                  {rec.rationale}
                </p>
                <div className="mt-3 px-4 py-2.5 border-t border-[color:var(--rule)] flex items-center justify-between gap-2">
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-[color:var(--ink-mute)]">
                    ~{rec.formattedFinish}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      const created = await addBook({
                        title: rec.seed.title,
                        author: rec.seed.author,
                        isbn: rec.seed.isbn || null,
                        genre: rec.seed.genre,
                        subgenre: rec.seed.subgenre,
                        page_count: rec.seed.page_count,
                        word_count_estimate: rec.seed.word_count_estimate,
                        difficulty_band: rec.seed.difficulty_band,
                        medium_default: 'physical',
                        description: rec.seed.description,
                        source: rec.seed.source,
                        status: 'tbr',
                        sample_passages: rec.seed.sample_passages,
                      });
                      await addTbrItem({ bookId: created.id });
                    }}
                    className="btn-ghost !py-1.5 !px-2.5 !text-[11px]"
                  >
                    <Plus className="w-3 h-3" aria-hidden="true" />
                    To the pile
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Catalogue picks */}
      {shelfPicks.length > 0 && (
        <section aria-labelledby="beyond-heading">
          <div className="ledger-head">
            <h2
              id="beyond-heading"
              className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-[color:var(--ink-mute)] flex items-center gap-1.5"
            >
              <Layers className="w-3 h-3" aria-hidden="true" />
              Beyond your shelf
            </h2>
          </div>
          <div className="card-paper divide-y divide-[color:var(--rule)]">
            {shelfPicks.map((pick) => (
              <article
                key={pick.seed.catalogId}
                className="flex flex-wrap sm:flex-nowrap items-center gap-3 px-4 py-3 min-w-0"
              >
                <span
                  className="w-1 self-stretch shrink-0"
                  style={{ backgroundColor: pick.seed.cover_color || 'var(--accent)' }}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <h3 className="font-display text-[14.5px] font-semibold truncate">
                      {pick.seed.title}
                    </h3>
                    <span className="font-mono text-[9.5px] tnum text-[color:var(--accent)] shrink-0">
                      {pick.score}
                    </span>
                  </div>
                  <p className="text-[10.5px] text-[color:var(--ink-mute)] truncate">
                    {pick.seed.author} · {pick.seed.page_count}p · {pick.reasons.join(' · ')}
                  </p>
                </div>
                <span className="hidden sm:block font-mono text-[9.5px] text-[color:var(--ink-mute)] shrink-0">
                  ~{Math.max(1, Math.round(pick.estimatedMinutes / 60))}h
                </span>
                <button
                  type="button"
                  disabled={savingPick === pick.seed.catalogId}
                  onClick={async () => {
                    setSavingPick(pick.seed.catalogId);
                    try {
                      const created = await addBook({
                        title: pick.seed.title,
                        author: pick.seed.author,
                        isbn: pick.seed.isbn || null,
                        genre: pick.seed.genre,
                        subgenre: pick.seed.subgenre,
                        page_count: pick.seed.page_count,
                        word_count_estimate: pick.seed.word_count_estimate,
                        difficulty_band: pick.seed.difficulty_band,
                        medium_default: 'physical',
                        description: pick.seed.description,
                        source: pick.seed.source,
                        status: 'tbr',
                        sample_passages: pick.seed.sample_passages as never,
                      });
                      await addTbrItem({ bookId: created.id });
                      setShelfPicks((prev) =>
                        prev.filter((p) => p.seed.catalogId !== pick.seed.catalogId)
                      );
                      notify('Added to the pile', 'success');
                    } catch {
                      notify('Could not add that book', 'error');
                    } finally {
                      setSavingPick(null);
                    }
                  }}
                  className="btn-ghost !py-1.5 !px-2.5 !text-[11px] shrink-0"
                >
                  <Plus className="w-3 h-3" aria-hidden="true" />
                  {savingPick === pick.seed.catalogId ? 'Adding…' : 'On the pile'}
                </button>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
