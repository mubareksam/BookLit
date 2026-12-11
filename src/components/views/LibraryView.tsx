'use client';

import React, { useMemo, useState } from 'react';
import { BookOpen, Play, Plus, Search, Star } from 'lucide-react';
import { useBooklit } from '@/context/BooklitContext';
import { Book, GENRE_META } from '@/lib/types';
import { Empty, PageHeader } from '@/components/ui/Spread';

const FILTERS: Array<{ id: 'all' | Book['status']; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'reading', label: 'Reading' },
  { id: 'tbr', label: 'To read' },
  { id: 'paused', label: 'Paused' },
  { id: 'finished', label: 'Finished' },
];

const STATUS_LABEL: Record<Book['status'], string> = {
  reading: 'Reading',
  tbr: 'To read',
  paused: 'Paused',
  finished: 'Finished',
};

/**
 * The shelf register.
 *
 * A library is a list before it is a gallery: one ruled row per book, with the
 * spine at the left and the numbers in columns you can scan down. On a phone
 * each row folds into a compact card without losing the columns.
 */
export function LibraryView() {
  const { books, openSessionFlow, setSelectedBookId, setAddBookModalOpen } = useBooklit();
  const [filter, setFilter] = useState<'all' | Book['status']>('all');
  const [search, setSearch] = useState('');

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: books.length };
    for (const b of books) map[b.status] = (map[b.status] ?? 0) + 1;
    return map;
  }, [books]);

  const filtered = useMemo(() => {
    return books.filter((b) => {
      if (filter !== 'all' && b.status !== filter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return b.title.toLowerCase().includes(q) || b.author.toLowerCase().includes(q);
      }
      return true;
    });
  }, [books, filter, search]);

  return (
    <div className="space-y-6 min-w-0">
      <PageHeader
        folio="02"
        kicker="Shelf register"
        title="Library"
        lede={
          books.length === 0
            ? 'Nothing catalogued yet.'
            : `${books.length} book${books.length === 1 ? '' : 's'} — ${
                counts.reading ?? 0
              } open, ${counts.tbr ?? 0} waiting, ${counts.finished ?? 0} finished.`
        }
        actions={
          <button type="button" onClick={() => setAddBookModalOpen(true)} className="btn-ink">
            <Plus className="w-4 h-4" aria-hidden="true" />
            Add a book
          </button>
        }
      />

      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div
          className="flex items-center gap-4 overflow-x-auto no-scrollbar border-b border-[color:var(--rule)] min-w-0"
          role="tablist"
          aria-label="Filter by shelf"
        >
          {FILTERS.map((f) => {
            const active = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(f.id)}
                className={`relative shrink-0 pb-2 font-mono text-[10px] uppercase tracking-[0.12em] transition-colors ${
                  active
                    ? 'text-[color:var(--ink)] font-semibold'
                    : 'text-[color:var(--ink-mute)] hover:text-[color:var(--ink-soft)]'
                }`}
              >
                {f.label}
                <span className="ml-1 text-[9px] tabular-nums text-[color:var(--ink-mute)]">
                  {counts[f.id] ?? 0}
                </span>
                {active && (
                  <span
                    className="absolute -bottom-px inset-x-0 h-[2px] bg-[color:var(--accent)]"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>

        <div className="relative w-full md:w-72 shrink-0">
          <Search
            className="w-3.5 h-3.5 text-[color:var(--ink-mute)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <label htmlFor="library-filter" className="sr-only">
            Filter books by title or author
          </label>
          <input
            id="library-filter"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Find a title or author…"
            className="field !pl-8 !py-2 !text-[12px]"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <Empty
          icon={<BookOpen className="w-6 h-6" aria-hidden="true" />}
          title={books.length === 0 ? 'The shelf is empty' : 'No book on this shelf'}
          note={
            books.length === 0
              ? 'scan a barcode or type a title to open the register.'
              : 'switch the shelf, or add the next one.'
          }

        />
      ) : (
        <div className="card-paper overflow-hidden">
          {/* Column head */}
          <div className="hidden md:grid grid-cols-[minmax(0,1fr)_92px_150px_78px_104px] items-center gap-4 px-4 py-2.5 border-b border-[color:var(--rule-strong)] font-mono text-[9px] uppercase tracking-[0.14em] text-[color:var(--ink-mute)]">
            <span>Book</span>
            <span>Shelf</span>
            <span>Progress</span>
            <span className="text-right">Pages</span>
            <span className="text-right">Action</span>
          </div>

          <ul className="divide-y divide-[color:var(--rule)]">
            {filtered.map((book) => {
              const pct = Math.min(
                100,
                Math.round((book.current_page / Math.max(1, book.page_count)) * 100)
              );
              const done = book.status === 'finished';
              return (
                <li
                  key={book.id}
                  className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_92px_150px_78px_104px] md:items-center gap-x-4 gap-y-3 px-4 py-3.5 hover:bg-[color:var(--sheet-2)]/40 transition-colors"
                >
                  {/* Book */}
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => setSelectedBookId(book.id)}
                      aria-label={`Open ${book.title}`}
                      className="relative w-[34px] h-[48px] shrink-0 flex items-end p-1 pl-1.5 overflow-hidden text-left"
                      style={{ backgroundColor: 'var(--accent-deep)' }}
                    >
                      <span
                        className="absolute inset-y-0 left-0 w-[2px] bg-black/30"
                        aria-hidden="true"
                      />
                      <span className="relative font-display text-[6px] font-semibold leading-tight text-[color:var(--paper)] line-clamp-4">
                        {book.title}
                      </span>
                    </button>
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => setSelectedBookId(book.id)}
                        className="block max-w-full truncate text-left font-display text-[15.5px] font-semibold leading-tight hover:text-[color:var(--accent)] transition-colors"
                      >
                        {book.title}
                      </button>
                      <p className="text-[11px] text-[color:var(--ink-mute)] truncate">
                        {book.author}
                        <span className="mx-1 text-[color:var(--rule-strong)]">·</span>
                        {GENRE_META[book.genre[0]]?.label ?? 'Book'}
                        {book.rating ? (
                          <span className="inline-flex items-center gap-0.5 ml-1.5 text-signal-warn">
                            <Star className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
                            {book.rating}
                          </span>
                        ) : null}
                      </p>
                    </div>
                  </div>

                  {/* Shelf */}
                  <div>
                    <span
                      className={`inline-flex font-mono text-[9px] uppercase tracking-[0.08em] px-1.5 py-0.5 border ${
                        done
                          ? 'border-[color:var(--accent)]/40 text-[color:var(--accent)]'
                          : 'border-[color:var(--rule-strong)] text-[color:var(--ink-mute)]'
                      }`}
                    >
                      {STATUS_LABEL[book.status]}
                    </span>
                  </div>

                  {/* Progress */}
                  <div className="flex items-center gap-2">
                    <div className="h-[5px] flex-1 bg-[color:var(--sheet-2)] border border-[color:var(--rule)] overflow-hidden">
                      <div
                        className="h-full bg-[color:var(--accent)]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="font-mono tnum text-[9.5px] text-[color:var(--ink-mute)] w-8 text-right">
                      {pct}%
                    </span>
                  </div>

                  {/* Pages */}
                  <div className="font-mono tnum text-[11px] text-[color:var(--ink-soft)] md:text-right">
                    <span className="md:hidden font-sans text-[10px] uppercase tracking-[0.08em] text-[color:var(--ink-mute)] mr-1.5">
                      Pages
                    </span>
                    {book.current_page}
                    <span className="text-[color:var(--ink-mute)]">/{book.page_count}</span>
                  </div>

                  {/* Action */}
                  <div className="md:text-right">
                    {!done ? (
                      <button
                        type="button"
                        onClick={() => openSessionFlow(book.id)}
                        className="btn-ghost !py-1.5 !px-2.5 !text-[11px]"
                      >
                        <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                        Read
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setSelectedBookId(book.id)}
                        className="btn-quiet md:justify-end"
                      >
                        Details
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
