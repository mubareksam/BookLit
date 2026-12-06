'use client';

import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { NotebookPen, Pin, PinOff, Plus, StickyNote, Trash2, X } from 'lucide-react';
import { useBooklit } from '@/context/BooklitContext';
import { NoteColor, NoteKind, ReadingNote } from '@/lib/types';

/**
 * The desk's margin.
 *
 * Two kinds of note, because readers keep two kinds of thought: a **sticky** is
 * a scrap you want in sight ("finish chapter 4 tonight"), and a **note** is a
 * page of thinking tied to a book and a page number. Stickies sit at the top in
 * a tilted grid; notes run underneath as ruled pages.
 */

const STICKY_TINT: Record<NoteColor, { bg: string; edge: string }> = {
  ochre: { bg: 'rgba(214, 168, 92, 0.28)', edge: 'rgba(180, 118, 31, 0.35)' },
  spruce: { bg: 'rgba(47, 107, 87, 0.16)', edge: 'rgba(30, 68, 54, 0.3)' },
  rose: { bg: 'rgba(163, 58, 42, 0.14)', edge: 'rgba(163, 58, 42, 0.28)' },
  slate: { bg: 'rgba(84, 76, 64, 0.12)', edge: 'rgba(84, 76, 64, 0.25)' },
};

const COLORS: NoteColor[] = ['ochre', 'spruce', 'rose', 'slate'];

export function NotesView() {
  const { notes, saveNote, deleteNote, toggleNotePinned, books, notify } = useBooklit();
  const [composer, setComposer] = useState<null | {
    kind: NoteKind;
    note?: ReadingNote;
  }>(null);

  const stickies = useMemo(() => notes.filter((n) => n.kind === 'sticky'), [notes]);
  const pages = useMemo(() => notes.filter((n) => n.kind === 'note'), [notes]);
  const bookTitle = useMemo(() => new Map(books.map((b) => [b.id, b.title])), [books]);

  return (
    <div className="space-y-6 pb-20 min-w-0">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--ink-mute)]">
            <NotebookPen className="w-3 h-3" /> The margin
          </div>
          <h1 className="font-display text-2xl sm:text-[28px] font-semibold tracking-tight leading-tight">
            Notes
          </h1>
          <p className="text-xs text-[color:var(--ink-soft)] mt-0.5">
            {stickies.length} stick{stickies.length === 1 ? 'y' : 'ies'} · {pages.length}{' '}
            {pages.length === 1 ? 'note' : 'notes'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setComposer({ kind: 'sticky' })}
            className="btn-ghost !text-xs border border-[color:var(--line)]"
          >
            <StickyNote className="w-3.5 h-3.5" />
            Sticky
          </button>
          <button
            type="button"
            onClick={() => setComposer({ kind: 'note' })}
            className="btn-ink !text-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            New note
          </button>
        </div>
      </header>

      {/* Stickies: a real desk scatter, not a list */}
      <section className="space-y-2">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[color:var(--ink-mute)]">
          Stickies
        </h2>
        {stickies.length === 0 ? (
          <button
            type="button"
            onClick={() => setComposer({ kind: 'sticky' })}
            className="w-full rounded-xl border border-dashed border-[color:var(--line)] px-4 py-6 text-center text-[12px] text-[color:var(--ink-mute)] hover:border-[color:var(--line-strong)]"
          >
            Pin a thought you want to see every day.
          </button>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <AnimatePresence initial={false}>
              {stickies.map((note, index) => (
                <motion.div
                  key={note.id}
                  layout
                  initial={{ opacity: 0, y: 10, rotate: -1 }}
                  animate={{ opacity: 1, y: 0, rotate: index % 2 === 0 ? -1.2 : 1.1 }}
                  exit={{ opacity: 0, scale: 0.94 }}
                  transition={{ type: 'spring', stiffness: 320, damping: 30 }}
                  className="relative rounded-[3px] p-3 min-h-[112px] flex flex-col shadow-[0_2px_8px_rgba(27,23,18,0.08)]"
                  style={{
                    background: STICKY_TINT[note.color].bg,
                    borderTop: `1px solid ${STICKY_TINT[note.color].edge}`,
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setComposer({ kind: 'sticky', note })}
                    className="text-left min-w-0 flex-1"
                  >
                    {note.title && (
                      <div className="text-[12px] font-semibold leading-snug line-clamp-2">
                        {note.title}
                      </div>
                    )}
                    <p className="text-[11.5px] text-[color:var(--ink-soft)] leading-snug line-clamp-4 mt-0.5 whitespace-pre-wrap">
                      {note.body || 'Empty scrap'}
                    </p>
                  </button>
                  <div className="flex items-center justify-between pt-1.5">
                    <button
                      type="button"
                      aria-label={note.pinned ? 'Unpin' : 'Pin'}
                      onClick={() => toggleNotePinned(note.id)}
                      className="p-1 rounded text-[color:var(--ink-mute)] hover:text-[color:var(--ink)]"
                    >
                      {note.pinned ? <Pin className="w-3 h-3" /> : <PinOff className="w-3 h-3" />}
                    </button>
                    <button
                      type="button"
                      aria-label="Delete sticky"
                      onClick={() => deleteNote(note.id)}
                      className="p-1 rounded text-[color:var(--ink-mute)] hover:text-signal-danger"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}
      </section>

      {/* Notes: ruled pages */}
      <section className="space-y-2">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[color:var(--ink-mute)]">
          Notes
        </h2>
        {pages.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[color:var(--line)] px-4 py-8 text-center">
            <p className="text-[12.5px] text-[color:var(--ink-soft)]">
              A note can hold a quotation, a page number, or what you argued with.
            </p>
            <button
              type="button"
              onClick={() => setComposer({ kind: 'note' })}
              className="mt-3 btn-ghost !text-xs"
            >
              <Plus className="w-3.5 h-3.5" /> Start one
            </button>
          </div>
        ) : (
          <ul className="space-y-2">
            {pages.map((note) => (
              <li key={note.id}>
                <article className="rounded-xl card-paper px-4 py-3 group">
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setComposer({ kind: 'note', note })}
                      className="text-left min-w-0 flex-1"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ background: STICKY_TINT[note.color].edge }}
                        />
                        <h3 className="text-[13px] font-semibold truncate">
                          {note.title || 'Untitled note'}
                        </h3>
                      </div>
                      <p className="text-[12px] text-[color:var(--ink-soft)] leading-relaxed line-clamp-3 mt-1 whitespace-pre-wrap">
                        {note.body}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10.5px] text-[color:var(--ink-mute)]">
                        {note.book_id && bookTitle.get(note.book_id) && (
                          <span className="chip !py-0.5 !px-1.5">
                            {bookTitle.get(note.book_id)}
                            {note.page ? ` · p.${note.page}` : ''}
                          </span>
                        )}
                        <span>{new Date(note.updated_at).toLocaleDateString()}</span>
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-label="Delete note"
                      onClick={() => deleteNote(note.id)}
                      className="p-1.5 rounded-lg text-[color:var(--ink-mute)] hover:text-signal-danger shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </article>
              </li>
            ))}
          </ul>
        )}
      </section>

      <AnimatePresence>
        {composer && (
          <NoteComposer
            kind={composer.kind}
            note={composer.note}
            onClose={() => setComposer(null)}
            onSave={async (draft) => {
              try {
                await saveNote({
                  id: draft.id,
                  kind: draft.kind,
                  title: draft.title,
                  body: draft.body,
                  color: draft.color,
                  bookId: draft.bookId,
                  page: draft.page,
                  pinned: draft.pinned,
                });
                notify(draft.id ? 'Note updated' : 'Note saved', 'success');
                setComposer(null);
              } catch {
                notify('Could not save that note', 'error');
              }
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

function NoteComposer({
  kind,
  note,
  onClose,
  onSave,
}: {
  kind: NoteKind;
  note?: ReadingNote;
  onClose: () => void;
  onSave: (draft: {
    id?: string;
    kind: NoteKind;
    title: string;
    body: string;
    color: NoteColor;
    bookId: string | null;
    page: number | null;
    pinned: boolean;
  }) => void;
}) {
  const { books } = useBooklit();
  const [title, setTitle] = useState(note?.title ?? '');
  const [body, setBody] = useState(note?.body ?? '');
  const [color, setColor] = useState<NoteColor>(
    note?.color ?? (kind === 'sticky' ? 'ochre' : 'spruce')
  );
  const [bookId, setBookId] = useState(note?.book_id ?? '');
  const [page, setPage] = useState(note?.page ? String(note.page) : '');
  const [pinned, setPinned] = useState(note?.pinned ?? kind === 'sticky');

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[70] bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={kind === 'sticky' ? 'Sticky note' : 'Note'}
    >
      <motion.div
        initial={{ y: 24, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 16, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 320, damping: 32 }}
        onClick={(event) => event.stopPropagation()}
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl card-paper-lift p-4 sm:p-5 space-y-3 max-h-[90dvh] overflow-y-auto"
      >
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[color:var(--ink-mute)]">
            {note ? 'Edit' : 'New'} {kind === 'sticky' ? 'sticky' : 'note'}
          </span>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 rounded-lg hover:bg-[color:var(--paper)]">
            <X className="w-4 h-4" />
          </button>
        </div>

        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={kind === 'sticky' ? 'A short heading' : 'Title'}
          className="w-full rounded-xl border border-[color:var(--line)] bg-[color:var(--surface)] px-3 py-2 text-[13px] font-medium outline-none focus:border-[color:var(--accent)]"
        />
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={kind === 'sticky' ? 4 : 8}
          placeholder={kind === 'sticky' ? 'One thought, kept in sight.' : 'What struck you, and on which page.'}
          className="w-full rounded-xl border border-[color:var(--line)] bg-[color:var(--surface)] px-3 py-2 text-[13px] leading-relaxed outline-none focus:border-[color:var(--accent)] resize-y"
        />

        <div className="flex flex-wrap items-center gap-2">
          {COLORS.map((tone) => (
            <button
              key={tone}
              type="button"
              onClick={() => setColor(tone)}
              aria-label={`${tone} ink`}
              aria-pressed={color === tone}
              className={`w-6 h-6 rounded-full border transition ${
                color === tone ? 'ring-2 ring-[color:var(--accent)] ring-offset-1' : ''
              }`}
              style={{
                background: STICKY_TINT[tone].bg,
                borderColor: STICKY_TINT[tone].edge,
              }}
            />
          ))}

          {kind === 'note' && (
            <>
              <select
                value={bookId}
                onChange={(e) => setBookId(e.target.value)}
                className="ml-auto rounded-lg border border-[color:var(--line)] bg-[color:var(--surface)] px-2 py-1.5 text-[11.5px] max-w-[46%]"
              >
                <option value="">No book</option>
                {books.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title}
                  </option>
                ))}
              </select>
              <input
                value={page}
                onChange={(e) => setPage(e.target.value.replace(/[^0-9]/g, ''))}
                inputMode="numeric"
                placeholder="Page"
                className="w-16 rounded-lg border border-[color:var(--line)] bg-[color:var(--surface)] px-2 py-1.5 text-[11.5px]"
              />
            </>
          )}
        </div>

        {kind === 'sticky' && (
          <label className="flex items-center gap-2 text-[11.5px] text-[color:var(--ink-soft)]">
            <input
              type="checkbox"
              checked={pinned}
              onChange={(e) => setPinned(e.target.checked)}
              className="accent-[color:var(--accent)]"
            />
            Keep at the top of the desk
          </label>
        )}

        <button
          type="button"
          onClick={() =>
            onSave({
              id: note?.id,
              kind,
              title,
              body,
              color,
              bookId: bookId || null,
              page: page ? Number(page) : null,
              pinned,
            })
          }
          disabled={!title.trim() && !body.trim()}
          className="btn-ink w-full !text-[13px] disabled:opacity-40"
        >
          {note ? 'Save changes' : kind === 'sticky' ? 'Stick it' : 'Save note'}
        </button>
      </motion.div>
    </motion.div>
  );
}
