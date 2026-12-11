'use client';

import React, { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useMotionValue, useTransform } from 'framer-motion';
import { ArrowDown, ArrowUp, BookPlus, Clock3, Layers, Play, Trash2 } from 'lucide-react';
import { useBooklit } from '@/context/BooklitContext';
import { GENRE_META } from '@/lib/types';
import { predictBookFinish } from '@/lib/domain/speedModel';
import { Empty, PageHeader, Panel, StatStrip } from '@/components/ui/Spread';

/**
 * The pile — a queue you can read, with one book pulled out in front.
 *
 * Up next is a physical card you can drag (right opens it, left buries it), and
 * the rest of the pile is the queue itself: numbered, ordered, with the time
 * each book will take at your measured pace. Nothing is hidden behind a deck.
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

  return (
    <div className="space-y-6 min-w-0">
      <PageHeader
        folio="03"
        kicker="The pile"
        title={activeTbr.length === 0 ? 'Nothing waiting' : 'What comes next'}
        lede={
          activeTbr.length === 0
            ? undefined
            : `${activeTbr.length} book${activeTbr.length === 1 ? '' : 's'} — about ${Math.max(
                1,
                Math.round(totalMinutes / 60)
              )}h at your measured pace.`
        }
        actions={
          <button type="button" onClick={() => setAddBookModalOpen(true)} className="btn-ink">
            <BookPlus className="w-4 h-4" aria-hidden="true" />
            Add to the pile
          </button>
        }
      />

      {activeTbr.length === 0 ? (
        <Empty
          icon={<Layers className="w-6 h-6" aria-hidden="true" />}
          title="The pile is clear"
          note="a reader always has a next book"
          action={
            <button type="button" onClick={() => setAddBookModalOpen(true)} className="btn-ghost">
              <BookPlus className="w-3.5 h-3.5" aria-hidden="true" /> Add the next one
            </button>
          }
        />
      ) : (
        <>
          <StatStrip
            items={[
              { label: 'Waiting', value: activeTbr.length },
              { label: 'Reading time', value: `${Math.max(1, Math.round(totalMinutes / 60))}h` },
              {
                label: 'At your pace',
                value:
                  weeksAhead > 0 ? (weeksAhead < 1.5 ? '~1 wk' : `${Math.round(weeksAhead)} wks`) : '—',
                hint: 'if you read as you have',
              },
              { label: 'Top of pile', value: activeTbr[0] ? '01' : '—', accent: true },
            ]}
          />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 min-w-0">
              <Panel title="The queue" bodyClassName="py-1">
                <ul className="divide-y divide-[color:var(--rule)]">
                  {activeTbr.map((item, idx) => {
                    const book = item.book_id ? booksById.get(item.book_id) : null;
                    const pred = estimate(item);
                    const title = book?.title ?? item.free_text_title ?? 'Untitled book';
                    const author = book?.author ?? item.free_text_author ?? 'Unknown author';
                    const genreKey = book?.genre[0] ?? item.free_text_genre ?? 'general_nonfiction';
                    return (
                      <li
                        key={item.id}
                        className="grid grid-cols-[34px_minmax(0,1fr)_auto] items-center gap-3 px-3 sm:px-4 py-2.5 hover:bg-[color:var(--sheet-2)]/40 transition-colors"
                      >
                        <span
                          className={`font-mono text-[11px] tnum text-center py-0.5 border ${
                            idx === 0
                              ? 'border-[color:var(--accent)] text-[color:var(--accent)]'
                              : 'border-transparent text-[color:var(--ink-mute)]'
                          }`}
                        >
                          {String(idx + 1).padStart(2, '0')}
                        </span>

                        <button
                          type="button"
                          onClick={() => book && setSelectedBookId(book.id)}
                          className="min-w-0 text-left group"
                        >
                          <span className="block truncate text-[13px] font-medium group-hover:text-[color:var(--accent)]">
                            {title}
                          </span>
                          <span className="block truncate text-[10.5px] text-[color:var(--ink-mute)]">
                            {author}
                            <span className="mx-1">·</span>
                            {GENRE_META[genreKey]?.label}
                            {pred && (
                              <>
                                <span className="mx-1">·</span>
                                <span className="font-mono">~{pred.formattedExpected}</span>
                              </>
                            )}
                          </span>
                        </button>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            aria-label="Move up the pile"
                            disabled={idx === 0}
                            onClick={() => bump(item.id, -1)}
                            className="btn-quiet !p-1.5 disabled:opacity-25"
                          >
                            <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            aria-label="Move down the pile"
                            disabled={idx === activeTbr.length - 1}
                            onClick={() => bump(item.id, 1)}
                            className="btn-quiet !p-1.5 disabled:opacity-25"
                          >
                            <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            aria-label="Remove from the pile"
                            onClick={() => deleteTbrItem(item.id)}
                            className="btn-quiet !p-1.5 hover:!text-signal-danger"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => start(item)}
                            className="btn-ghost !py-1.5 !px-2.5 !text-[11px] ml-1"
                          >
                            <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                            Open
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </Panel>
            </div>

            <aside className="lg:col-span-5 order-first lg:order-none min-w-0">
              <div className="lg:sticky lg:top-[86px]">
                <div className="relative select-none h-[268px] sm:h-[252px]">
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
                  Drag the card right to open it, left to bury it — or use the queue.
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
              </div>
            </aside>
          </div>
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
      className="absolute inset-x-3 sm:inset-x-6 top-0 h-[236px] sm:h-[220px] rounded-[6px] card-paper-lift cursor-grab active:cursor-grabbing touch-pan-y"
    >
      {/* Direction cues live on the card, so the gesture explains itself. */}
      <motion.div
        style={{ opacity: openOpacity }}
        className="pointer-events-none absolute inset-0 rounded-[6px] border-2 border-[color:var(--accent)] bg-[color:var(--accent-soft)]/40 flex items-center justify-center"
      >
        <span className="inline-flex items-center gap-2 font-display text-lg font-semibold text-[color:var(--accent-deep)]">
          <Play className="w-5 h-5 fill-current" /> Open this one
        </span>
      </motion.div>
      <motion.div
        style={{ opacity: buryOpacity }}
        className="pointer-events-none absolute inset-0 rounded-[6px] border-2 border-[color:var(--line-strong)] bg-[color:var(--paper)]/70 flex items-center justify-center"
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
