'use client';

import React, { useMemo, useState } from 'react';
import { BookOpen, Play, Plus, Search, Star } from 'lucide-react';
import { useBooklit } from '@/context/BooklitContext';
import { Book, GENRE_META } from '@/lib/types';

const FILTERS: Array<{ id: 'all' | Book['status']; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'reading', label: 'Reading' },
  { id: 'tbr', label: 'To read' },
  { id: 'paused', label: 'Paused' },
  { id: 'finished', label: 'Finished' },
];

/** The shelf: one card per book, with the spine and the page count as content. */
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
    <div className="space-y-5 pb-20 min-w-0">
      <header className="flex flex-wrap items-end justify-between gap-3 pb-4 border-b border-[color:var(--rule-strong)]">
        <div className="min-w-0">
          <div className="kicker">
            <span>Vol. {String(books.length).padStart(2, '0')}</span>
            <span className="text-[color:var(--rule-strong)]" aria-hidden="true">
              /
            </span>
            <span>Shelf register</span>
          </div>
          <h1 className="page-title mt-1.5">Library</h1>
          <p className="page-lede mt-1">
            {books.length === 0
              ? 'Nothing catalogued yet.'
              : `${books.length} book${books.length === 1 ? '' : 's'} on the shelf — ` +
                `${counts.reading ?? 0} open, ${counts.finished ?? 0} finished.`}
          </p>
        </div>

        <button type="button" onClick={() => setAddBookModalOpen(true)} className="btn-ink shrink-0">
          <Plus className="w-4 h-4" aria-hidden="true" />
          Add a book
        </button>
      </header>

      <div className="flex flex-col sm:flex-row gap-3 sm:items-end justify-between min-w-0">
        <div className="min-w-0">
          <div className="kicker mb-1.5">Shelf</div>
          <div
            className="flex items-center gap-3 overflow-x-auto no-scrollbar border-b border-[color:var(--rule)]"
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
                  className={`relative shrink-0 pb-1.5 font-mono text-[10px] uppercase tracking-[0.12em] transition-colors ${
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
        </div>

        <div className="relative w-full sm:w-64 shrink-0">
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
            placeholder="Filter by title or author…"
            className="field !pl-8 !py-1.5 !text-[12px]"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="empty-sheet px-6 py-12 text-center">
          <BookOpen className="w-6 h-6 mx-auto text-[color:var(--accent)]" aria-hidden="true" />
          <p className="mt-3 font-display text-[19px] font-semibold">
            {books.length === 0 ? 'No books catalogued' : 'No book on this shelf'}
          </p>
          <p className="hand mt-1 text-[19px]">
            {books.length === 0
              ? 'scan a barcode or type a title to open the register.'
              : 'switch the shelf filter, or add the next one.'}
          </p>
          {books.length === 0 && (
            <button
              type="button"
              onClick={() => setAddBookModalOpen(true)}
              className="btn-ghost mt-4"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add a book
            </button>
          )}
        </div>
      ) : (
        <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((book) => {
            const pct = Math.min(
              100,
              Math.round((book.current_page / Math.max(1, book.page_count)) * 100)
            );
            const done = book.status === 'finished';
            return (
              <li key={book.id} className="card-paper interactive p-4 flex flex-col gap-3 min-w-0">
                <div className="flex gap-3.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setSelectedBookId(book.id)}
                    className="relative w-[42px] h-[58px] shrink-0 flex items-end p-1.5 pl-2 overflow-hidden text-left"
                    style={{ backgroundColor: 'var(--accent-deep)' }}
                    aria-label={`Open ${book.title}`}
                  >
                    <span
                      className="absolute inset-y-0 left-0 w-[2px] bg-black/30"
                      aria-hidden="true"
                    />
                    <span
                      className="absolute inset-y-0 left-[2px] w-px bg-white/15"
                      aria-hidden="true"
                    />
                    <span className="relative font-display text-[7px] font-semibold leading-tight text-[color:var(--paper)] line-clamp-4">
                      {book.title}
                    </span>
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-[color:var(--accent)] truncate">
                        {GENRE_META[book.genre[0]]?.label ?? 'Book'}
                      </span>
                      <span
                        className={`font-mono text-[9px] uppercase tracking-[0.08em] px-1.5 py-0.5 border shrink-0 ${
                          done
                            ? 'border-[color:var(--accent)]/40 text-[color:var(--accent)]'
                            : 'border-[color:var(--rule-strong)] text-[color:var(--ink-mute)]'
                        }`}
                      >
                        {book.status === 'tbr' ? 'To read' : book.status}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedBookId(book.id)}
                      className="mt-0.5 font-display text-[16px] font-semibold leading-tight text-left hover:text-[color:var(--accent)] transition-colors truncate block max-w-full"
                    >
                      {book.title}
                    </button>
                    <p className="text-[11.5px] text-[color:var(--ink-mute)] truncate">
                      {book.author}
                    </p>
                  </div>
                </div>

                <div>
                  <div className="flex justify-between font-mono tnum text-[10px] text-[color:var(--ink-mute)]">
                    <span>
                      p.{book.current_page} / {book.page_count}
                    </span>
                    <span>{pct}%</span>
                  </div>
                  <div className="mt-1 h-[5px] border border-[color:var(--rule)] bg-[color:var(--sheet-2)] overflow-hidden">
                    <div
                      className="h-full bg-[color:var(--accent)]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-0.5 border-t border-[color:var(--rule)]/70">
                  {book.rating ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-signal-warn">
                      <Star className="w-3 h-3 fill-current" aria-hidden="true" />
                      {book.rating}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setSelectedBookId(book.id)}
                      className="btn-quiet !px-0"
                    >
                      Details
                    </button>
                  )}

                  {!done && (
                    <button
                      type="button"
                      onClick={() => openSessionFlow(book.id)}
                      className="btn-ghost !py-1.5 !px-2.5"
                    >
                      <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                      Read 
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
