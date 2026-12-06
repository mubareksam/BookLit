'use client';

import React, { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useMotionValue, useTransform } from 'framer-motion';
import { ArrowDown, ArrowUp, BookPlus, Clock3, Layers, Play, Trash2 } from 'lucide-react';
import { useBooklit } from '@/context/BooklitContext';
import { GENRE_META } from '@/lib/types';
import { predictBookFinish } from '@/lib/domain/speedModel';

/**
 * The pile.
 *
 * A to-do list asks you to work through it top to bottom. A pile of books asks
 * you to pick one up. So the queue is drawn as a physical stack: one card in
 * front, two shoulders peeking behind it, and the rest of the shelf underneath
 * as spines. The front card can be dragged — right to open it, left to put it
 * back in the pile — which is faster than hunting for a small button and, more
 * importantly, feels like choosing a book.
 */
export function TbrView() {
  const {
    books,
    sessions,
    tbrItems,
    reorderTbrItems,
    promoteTbrToReading,
    deleteTbrItem,
    openSessionFlow,
    setAddBookModalOpen,
    setSelectedBookId,
  } = useBooklit();

  const booksById = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);
  const verifiedSessions = useMemo(
    () => sessions.filter((s) => s.verified && !s.strike_issued),
    [sessions]
  );

  const activeTbr = useMemo(
    () => tbrItems.filter((t) => !t.completed_at).sort((a, b) => a.priority - b.priority),
    [tbrItems]
  );

  const [leaving, setLeaving] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const say = (message: string) => {
    setHint(message);
    if (hintTimer.current) clearTimeout(hintTimer.current);
    hintTimer.current = setTimeout(() => setHint(null), 2600);
  };

  const estimate = (item: (typeof activeTbr)[number]) => {
    const book = item.book_id ? booksById.get(item.book_id) : null;
    if (!book) return null;
    return predictBookFinish(book, verifiedSessions, booksById);
  };

  const totalMinutes = useMemo(() => {
    let mins = 0;
    for (const item of activeTbr) {
      const book = item.book_id ? booksById.get(item.book_id) : null;
      mins += book ? predictBookFinish(book, verifiedSessions, booksById).expectedMinutes : 360;
    }
    return mins;
  }, [activeTbr, verifiedSessions, booksById]);

  const paceMinutes = useMemo(() => {
    const cutoff = Date.now() - 28 * 86_400_000;
    const recent = verifiedSessions.filter((s) => new Date(s.started_at).getTime() >= cutoff);
    if (!recent.length) return 0;
    const minutes = recent.reduce((sum, s) => sum + s.actual_minutes, 0);
    const days = new Set(recent.map((s) => s.started_at.slice(0, 10))).size || 1;
    return minutes / days;
  }, [verifiedSessions]);

  const weeksAhead = paceMinutes > 0 ? totalMinutes / (paceMinutes * 7) : 0;

  const start = async (item: (typeof activeTbr)[number]) => {
    setLeaving(item.id);
    await promoteTbrToReading(item.id);
    const book = item.book_id ? booksById.get(item.book_id) : null;
    if (book) openSessionFlow(book.id);
    setLeaving(null);
  };

  const setAside = async (item: (typeof activeTbr)[number]) => {
    const rest = activeTbr.filter((t) => t.id !== item.id);
    await reorderTbrItems([...rest.map((t) => t.id), item.id]);
    say('Moved to the bottom of the pile');
  };

  const bump = async (id: string, dir: -1 | 1) => {
    const idx = activeTbr.findIndex((t) => t.id === id);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= activeTbr.length) return;
    const next = [...activeTbr];
    [next[idx], next[target]] = [next[target], next[idx]];
    await reorderTbrItems(next.map((t) => t.id));
  };

  const top = activeTbr[0];
  const shoulders = activeTbr.slice(1, 3);
  const rest = activeTbr.slice(3);

  return (
    <div className="space-y-6 pb-20 min-w-0">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--ink-mute)]">
            <Layers className="w-3 h-3" /> The pile
          </div>
          <h1 className="font-display text-2xl sm:text-[28px] font-semibold tracking-tight leading-tight">
            {activeTbr.length === 0
              ? 'Nothing waiting'
              : `${activeTbr.length} ${activeTbr.length === 1 ? 'book' : 'books'} waiting`}
          </h1>
          <p className="text-xs text-[color:var(--ink-soft)] mt-0.5">
            {activeTbr.length > 0 && (
              <>
                about {Math.max(1, Math.round(totalMinutes / 60))}h of reading
                {weeksAhead > 0.4 && (
                  <>
                    {' '}
                    · roughly {weeksAhead < 1.5 ? 'a week' : `${Math.round(weeksAhead)} weeks`} at
                    your pace
                  </>
                )}
              </>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setAddBookModalOpen(true)}
          className="btn-ink inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl !text-xs shrink-0"
        >
          <BookPlus className="w-4 h-4" />
          Add to the pile
        </button>
      </header>

      {activeTbr.length === 0 ? (
        <div className="rounded-[22px] border border-dashed border-[color:var(--line)] px-6 py-12 text-center">
          <div className="mx-auto w-14 h-14 rounded-2xl border border-[color:var(--line)] bg-[color:var(--surface)] grid place-items-center rotate-[-3deg]">
            <Layers className="w-6 h-6 text-[color:var(--ink-mute)]" strokeWidth={1.5} />
          </div>
          <p className="font-display text-lg font-semibold mt-4">The pile is clear</p>
          <p className="hand text-lg text-[color:var(--ink-soft)] mt-1">
            a reader always has a next book
          </p>
          <p className="text-xs text-[color:var(--ink-mute)] mt-2 max-w-sm mx-auto leading-relaxed">
            Add what you want to read next. Each book shows how long it will take at your own
            measured pace, so the pile stays honest.
          </p>
        </div>
      ) : (
        <>
          {/* The deck */}
          <section className="relative select-none" aria-label="Next book to read">
            <div className="relative mx-auto max-w-xl h-[268px] sm:h-[252px]">
              {shoulders
                .slice()
                .reverse()
                .map((item, i) => {
                  const depth = i + 1; // 2 then 1
                  const book = item.book_id ? booksById.get(item.book_id) : null;
                  return (
                    <div
                      key={item.id}
                      aria-hidden="true"
                      className="absolute inset-x-3 sm:inset-x-6 top-0 h-[236px] sm:h-[220px] rounded-[20px] card-paper"
                      style={{
                        transform: `translateY(${depth * -13}px) scale(${1 - depth * 0.035}) rotate(${depth === 1 ? 1.6 : -2.2}deg)`,
                        opacity: depth === 2 ? 0.55 : 0.8,
                        zIndex: 10 - depth,
                      }}
                    >
                      <div className="p-4 opacity-0">
                        <div className="text-sm font-semibold">{book?.title ?? item.free_text_title}</div>
                      </div>
                    </div>
                  );
                })}

              <AnimatePresence mode="popLayout">
                {top && (
                  <PileCard
                    key={top.id}
                    item={top}
                    book={top.book_id ? booksById.get(top.book_id) ?? null : null}
                    estimate={estimate(top)}
                    leaving={leaving === top.id}
                    onOpen={() => start(top)}
                    onSetAside={() => setAside(top)}
                    onRemove={() => deleteTbrItem(top.id)}
                    onDetail={() => {
                      const book = top.book_id ? booksById.get(top.book_id) : null;
                      if (book) setSelectedBookId(book.id);
                    }}
                  />
                )}
              </AnimatePresence>
            </div>

            <p className="mt-3 text-center text-[11px] text-[color:var(--ink-mute)]">
              Drag the card right to open it, left to bury it — or use the buttons.
            </p>
            <AnimatePresence>
              {hint && (
                <motion.p
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="mt-1 text-center text-[11px] text-[color:var(--accent)] font-medium"
                >
                  {hint}
                </motion.p>
              )}
            </AnimatePresence>
          </section>

          {/* The stack behind it */}
          {rest.length > 0 && (
            <section className="space-y-2">
              <div className="flex items-baseline justify-between">
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[color:var(--ink-mute)]">
                  Further down
                </h2>
                <span className="text-[11px] text-[color:var(--ink-mute)]">
                  {rest.length} more
                </span>
              </div>

              <ul className="space-y-1.5">
                {rest.map((item, idx) => {
                  const book = item.book_id ? booksById.get(item.book_id) : null;
                  const pred = estimate(item);
                  const title = book?.title ?? item.free_text_title ?? 'Untitled book';
                  const author = book?.author ?? item.free_text_author ?? 'Unknown author';
                  const genreKey = book?.genre[0] ?? item.free_text_genre ?? 'general_nonfiction';
                  const spine = GENRE_META[genreKey]?.badgeColor ?? '#8A7F6E';
                  return (
                    <li
                      key={item.id}
                      className="group flex items-stretch gap-0 rounded-xl border border-[color:var(--line)] bg-[color:var(--surface)]/70 overflow-hidden transition hover:border-[color:var(--line-strong)]"
                    >
                      <span
                        aria-hidden="true"
                        className="w-[5px] shrink-0"
                        style={{ background: spine }}
                      />
                      <div className="flex items-center gap-2 px-2.5 py-2 min-w-0 flex-1">
                        <div className="min-w-0 flex-1">
                          <div className="text-[13px] font-semibold truncate">{title}</div>
                          <div className="text-[11px] text-[color:var(--ink-mute)] truncate">
                            {author} · {GENRE_META[genreKey]?.label}
                          </div>
                        </div>
                        {pred && (
                          <span className="hidden sm:inline font-mono text-[11px] text-[color:var(--ink-soft)] shrink-0">
                            ~{pred.formattedExpected}
                          </span>
                        )}
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            aria-label="Move up the pile"
                            disabled={idx === 0}
                            onClick={() => bump(item.id, -1)}
                            className="p-1.5 rounded-md text-[color:var(--ink-mute)] hover:bg-[color:var(--paper)] disabled:opacity-25"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Move down the pile"
                            disabled={idx === rest.length - 1}
                            onClick={() => bump(item.id, 1)}
                            className="p-1.5 rounded-md text-[color:var(--ink-mute)] hover:bg-[color:var(--paper)] disabled:opacity-25"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Remove from the pile"
                            onClick={() => deleteTbrItem(item.id)}
                            className="p-1.5 rounded-md text-[color:var(--ink-mute)] hover:text-signal-danger hover:bg-[color:var(--paper)]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function PileCard({
  item,
  book,
  estimate,
  leaving,
  onOpen,
  onSetAside,
  onRemove,
  onDetail,
}: {
  item: { id: string; free_text_title?: string | null; free_text_author?: string | null; free_text_genre?: string | null };
  book: { id: string; title: string; author: string; genre: string[]; page_count: number } | null;
  estimate: { formattedExpected: string; expectedMinutes: number } | null;
  leaving: boolean;
  onOpen: () => void;
  onSetAside: () => void;
  onRemove: () => void;
  onDetail: () => void;
}) {
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-220, 0, 220], [-7, 0, 7]);
  const openOpacity = useTransform(x, [0, 90, 150], [0, 0.35, 1]);
  const buryOpacity = useTransform(x, [-150, -90, 0], [1, 0.35, 0]);

  const title = book?.title ?? item.free_text_title ?? 'Untitled book';
  const author = book?.author ?? item.free_text_author ?? 'Unknown author';
  const genreKey = (book?.genre?.[0] ?? item.free_text_genre ?? 'general_nonfiction') as keyof typeof GENRE_META;
  const spine = GENRE_META[genreKey]?.badgeColor ?? '#8A7F6E';
  const label = GENRE_META[genreKey]?.label ?? 'General';

  return (
    <motion.div
      drag="x"
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.22}
      style={{ x, rotate, zIndex: 20 }}
      initial={{ opacity: 0, y: 14, scale: 0.98 }}
      animate={{ opacity: leaving ? 0 : 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -18, rotate: 2 }}
      transition={{ type: 'spring', stiffness: 320, damping: 30 }}
      onDragEnd={(_, info) => {
        if (info.offset.x > 110) onOpen();
        else if (info.offset.x < -110) onSetAside();
      }}
      className="absolute inset-x-3 sm:inset-x-6 top-0 h-[236px] sm:h-[220px] rounded-[20px] card-paper-lift cursor-grab active:cursor-grabbing touch-pan-y"
    >
      {/* Direction cues live on the card, so the gesture explains itself. */}
      <motion.div
        style={{ opacity: openOpacity }}
        className="pointer-events-none absolute inset-0 rounded-[20px] border-2 border-[color:var(--accent)] bg-[color:var(--accent-soft)]/40 flex items-center justify-center"
      >
        <span className="inline-flex items-center gap-2 font-display text-lg font-semibold text-[color:var(--accent-deep)]">
          <Play className="w-5 h-5 fill-current" /> Open this one
        </span>
      </motion.div>
      <motion.div
        style={{ opacity: buryOpacity }}
        className="pointer-events-none absolute inset-0 rounded-[20px] border-2 border-[color:var(--line-strong)] bg-[color:var(--paper)]/70 flex items-center justify-center"
      >
        <span className="inline-flex items-center gap-2 font-display text-lg font-semibold text-[color:var(--ink-soft)]">
          <Layers className="w-5 h-5" /> Bury it
        </span>
      </motion.div>

      <div className="relative h-full flex flex-col p-4 sm:p-5">
        <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--ink-mute)]">
          <span className="w-1.5 h-1.5 rounded-full" style={{ background: spine }} />
          Up next
          <span className="text-[color:var(--ink-mute)]/70 normal-case tracking-normal font-normal">
            · {label}
          </span>
        </div>

        <button type="button" onClick={onDetail} className="text-left mt-2 min-w-0">
          <h2 className="font-display text-[21px] sm:text-[23px] font-semibold leading-[1.15] tracking-tight line-clamp-2">
            {title}
          </h2>
          <p className="text-[12.5px] text-[color:var(--ink-soft)] truncate mt-0.5">{author}</p>
        </button>

        <div className="mt-auto flex flex-wrap items-center gap-2">
          {estimate && (
            <span className="inline-flex items-center gap-1 chip">
              <Clock3 className="w-3 h-3" />
              ~{estimate.formattedExpected}
            </span>
          )}
          {book && (
            <span className="chip">{book.page_count} pages</span>
          )}
        </div>

        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={onOpen}
            className="btn-ink !text-[12px] flex-1"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Open now
          </button>
          <button type="button" onClick={onSetAside} aria-label="Bury in the pile" className="btn-ghost" title="Bury in the pile">
            <ArrowDown className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onRemove}
            aria-label="Remove from the pile"
            className="btn-ghost hover:text-signal-danger"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </motion.div>
  );
}
