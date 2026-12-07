'use client';

import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { NotebookPen, Pin, PinOff, Plus, StickyNote, Trash2, X } from 'lucide-react';
import { useBooklit } from '@/context/BooklitContext';
import {
  NoteColor,
  NoteFont,
  NoteKind,
  ReadingNote,
  NoteLayout,
  NOTE_FONT_STACKS,
} from '@/lib/types';
import { NoteBoard, defaultLayout } from '@/components/NoteBoard';

/**
 * The desk's margin.
 *
 * Two kinds of note, because readers keep two kinds of thought: a **sticky** is
 * a scrap you want in sight ("finish chapter 4 tonight"), and a **note** is a
 * page of thinking tied to a book and a page number.
 *
 * Stickies live on the board — a free canvas you pan, zoom and drop them around,
 * in any colour, in a hand. Page notes stay as ruled pages underneath, because a
 * quotation with a page number is a document, not a scrap.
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
  const [tab, setTab] = useState<'board' | 'pages'>('board');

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
          <div className="flex rounded-xl border border-[color:var(--line)] p-0.5" role="tablist">
            {(
              [
                ['board', 'Board', StickyNote],
                ['pages', 'Pages', NotebookPen],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                  tab === id
                    ? 'bg-[color:var(--accent-soft)] text-[color:var(--accent-deep)]'
                    : 'text-[color:var(--ink-mute)] hover:text-[color:var(--ink)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setComposer({ kind: tab === 'board' ? 'sticky' : 'note' })}
            className="btn-ink !text-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            New
          </button>
        </div>
      </header>

      {tab === 'board' ? (
        <section className="space-y-2">
          <NoteBoard
            notes={stickies}
            onOpen={(note) => setComposer({ kind: 'sticky', note })}
            onMove={(id, layout) => {
              const note = notes.find((item) => item.id === id);
              if (!note) return;
              void saveNote({
                id: note.id,
                kind: note.kind,
                title: note.title,
                body: note.body,
                color: note.color,
                bookId: note.book_id,
                page: note.page,
                pinned: note.pinned,
                layout,
              });
            }}
            onRestyle={(id, layout) => {
              const note = notes.find((item) => item.id === id);
              if (!note) return;
              void saveNote({
                id: note.id,
                kind: note.kind,
                title: note.title,
                body: note.body,
                color: note.color,
                bookId: note.book_id,
                page: note.page,
                pinned: note.pinned,
                layout,
              });
            }}
            onCreate={async (layout) => {
              try {
                const created = await saveNote({
                  kind: 'sticky',
                  title: '',
                  body: '',
                  color: 'ochre',
                  layout,
                });
                setComposer({ kind: 'sticky', note: created });
              } catch {
                notify('Could not pin that sticky', 'error');
              }
            }}
            onDelete={(note) => {
              void deleteNote(note.id);
              notify('Sticky binned', 'info');
            }}
          />
          <p className="text-[10.5px] text-[color:var(--ink-mute)] leading-relaxed">
            Drag a scrap to move it · double-click to write · drag it onto the bin to throw it away ·
            wheel or pinch to zoom
          </p>
        </section>
      ) : null}

      {/* Notes: ruled pages */}
      {tab === 'pages' ? (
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
      ) : null}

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
                  layout: draft.layout,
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
    layout: NoteLayout | null;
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
  // The scrap keeps its place on the desk; the composer may change its ink and hand.
  const [layout, setLayout] = useState<NoteLayout | null>(note?.layout ?? null);
  const patchLayout = (patch: Partial<NoteLayout>) =>
    setLayout((current) => ({ ...(current ?? defaultLayout(0)), ...patch }));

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

          {kind === 'sticky' && (
            <>
              <label className="inline-flex items-center gap-1.5 text-[10.5px] text-[color:var(--ink-mute)] cursor-pointer">
                <input
                  type="color"
                  value={layout?.tint ?? '#F6E7B4'}
                  onChange={(event) => patchLayout({ tint: event.target.value })}
                  aria-label="Any colour for this scrap"
                  className="h-6 w-6 rounded border border-[color:var(--line)] bg-transparent p-0"
                />
                any colour
              </label>
              <div className="flex items-center gap-1 rounded-lg border border-[color:var(--line)] p-0.5">
                {(
                  [
                    ['hand', 'Aa', 'Handwriting'],
                    ['serif', 'Serif', 'Serif'],
                    ['sans', 'Sans', 'Sans'],
                  ] as const
                ).map(([font, label, title]) => (
                  <button
                    key={font}
                    type="button"
                    title={title}
                    aria-pressed={(layout?.font ?? 'hand') === font}
                    onClick={() => patchLayout({ font: font as NoteFont })}
                    className={`px-1.5 py-1 rounded text-[10.5px] ${
                      (layout?.font ?? 'hand') === font
                        ? 'bg-[color:var(--accent-soft)] font-semibold'
                        : 'text-[color:var(--ink-mute)]'
                    }`}
                    style={{ fontFamily: NOTE_FONT_STACKS[font as NoteFont] }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </>
          )}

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
              layout: kind === 'sticky' ? layout : null,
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
