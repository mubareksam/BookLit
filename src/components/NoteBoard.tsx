'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Hand, Minus, Move, Plus as PlusIcon, RotateCcw, Trash2, Type, X } from 'lucide-react';
import { NoteFont, NOTE_FONT_STACKS, NoteLayout, ReadingNote } from '@/lib/types';

/**
 * The desk itself.
 *
 * A 3000 × 2000 sheet you can pan and zoom, where a sticky is an *object* with a
 * position, not a row in a list. Dragging moves it, the bin eats it, the colour
 * picker takes any hex, and the hand is the default voice because these are
 * margin thoughts, not form fields.
 *
 * Two performance rules keep it honest on a mid-range phone:
 *   1. only notes intersecting the viewport are rendered (culling);
 *   2. a drag updates one local transform and writes to the store once, on drop.
 */

export const BOARD_W = 3000;
export const BOARD_H = 2000;
const SNAP = 8;
const MIN_ZOOM = 0.35;
const MAX_ZOOM = 1.9;

export const DEFAULT_TINTS = [
  '#F6E7B4',
  '#F7D9C4',
  '#DCE9CB',
  '#CFE3EC',
  '#E6D6F0',
  '#F2C9C4',
  '#EFE6D2',
  '#D9DCE3',
];

export function defaultLayout(index: number): NoteLayout {
  const columns = 5;
  return {
    x: 340 + (index % columns) * 300 + (index % 2 ? 18 : 0),
    y: 300 + Math.floor(index / columns) * 280,
    w: 248,
    h: 196,
    tint: DEFAULT_TINTS[index % DEFAULT_TINTS.length],
    font: 'hand',
    tilt: index % 2 === 0 ? -1.4 : 1.2,
    z: 10 + index,
  };
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface NoteBoardProps {
  notes: ReadingNote[];
  onOpen: (note: ReadingNote) => void;
  onMove: (id: string, layout: NoteLayout) => void;
  onRestyle: (id: string, layout: NoteLayout) => void;
  onCreate: (layout: NoteLayout) => void;
  onDelete: (note: ReadingNote) => void;
}

export function NoteBoard({ notes, onOpen, onMove, onRestyle, onCreate, onDelete }: NoteBoardProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [pan, setPan] = useState({ x: 40, y: 20 });
  const [zoom, setZoom] = useState(0.72);
  const [size, setSize] = useState({ w: 900, h: 560 });
  const [drag, setDrag] = useState<{ id: string; x: number; y: number; overBin: boolean } | null>(
    null
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [customTint, setCustomTint] = useState('#F6E7B4');
  const panning = useRef<{ pointerId: number; startX: number; startY: number; panX: number; panY: number } | null>(
    null
  );
  const pinch = useRef<{ distance: number; zoom: number } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());

  // --- viewport measurement -------------------------------------------------
  useEffect(() => {
    const element = viewportRef.current;
    if (!element) return undefined;
    const measure = () => setSize({ w: element.clientWidth, h: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // --- zoom with a wheel, anchored at the cursor ----------------------------
  useEffect(() => {
    const element = viewportRef.current;
    if (!element) return undefined;
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey || Math.abs(event.deltaY) > 40) {
        event.preventDefault();
        const rect = element.getBoundingClientRect();
        const px = event.clientX - rect.left;
        const py = event.clientY - rect.top;
        setZoom((current) => {
          const next = clamp(current * (event.deltaY > 0 ? 0.92 : 1.08), MIN_ZOOM, MAX_ZOOM);
          setPan((panNow) => ({
            x: px - ((px - panNow.x) * next) / current,
            y: py - ((py - panNow.y) * next) / current,
          }));
          return next;
        });
        return;
      }
      event.preventDefault();
      setPan((panNow) => ({ x: panNow.x - event.deltaX, y: panNow.y - event.deltaY }));
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, []);

  // --- culling: only what can be seen is rendered ---------------------------
  const visible = useMemo(() => {
    const rect: Rect = {
      x: (-pan.x + 0) / zoom,
      y: (-pan.y + 0) / zoom,
      w: size.w / zoom,
      h: size.h / zoom,
    };
    const pad = 120;
    const layoutOf = (note: ReadingNote, index: number) => note.layout ?? defaultLayout(index);
    const items = notes.map((note, index) => ({ note, layout: layoutOf(note, index) }));
    const shown = items.filter(({ layout }) =>
      layout.x + layout.w > rect.x - pad &&
      layout.x < rect.x + rect.w + pad &&
      layout.y + layout.h > rect.y - pad &&
      layout.y < rect.y + rect.h + pad
    );
    return { items, shown };
  }, [notes, pan, zoom, size]);

  const selected = useMemo(
    () => notes.find((note) => note.id === selectedId) ?? null,
    [notes, selectedId]
  );

  // --- drag a note ----------------------------------------------------------
  const startNoteDrag = (event: React.PointerEvent, note: ReadingNote, layout: NoteLayout) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    event.stopPropagation();
    (event.target as Element).setPointerCapture?.(event.pointerId);
    setSelectedId(note.id);
    setDrag({ id: note.id, x: layout.x, y: layout.y, overBin: false });
  };

  const onPointerMove = (event: React.PointerEvent) => {
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      if (!pinch.current) pinch.current = { distance, zoom };
      else {
        const ratio = distance / pinch.current.distance;
        setZoom(clamp(pinch.current.zoom * ratio, MIN_ZOOM, MAX_ZOOM));
      }
      return;
    }

    if (drag) {
      const rect = viewportRef.current?.getBoundingClientRect();
      if (!rect) return;
      const x = (event.clientX - rect.left - pan.x) / zoom - 24;
      const y = (event.clientY - rect.top - pan.y) / zoom - 18;
      const overBin = pointerOverBin(event.clientX, event.clientY, rect);
      setDrag((current) => (current ? { ...current, x, y, overBin } : current));
      return;
    }

    if (panning.current && panning.current.pointerId === event.pointerId) {
      setPan({
        x: panning.current.panX + (event.clientX - panning.current.startX),
        y: panning.current.panY + (event.clientY - panning.current.startY),
      });
    }
  };

  const endPointer = (event: React.PointerEvent) => {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinch.current = null;

    if (drag) {
      const rect = viewportRef.current?.getBoundingClientRect();
      const note = notes.find((item) => item.id === drag.id);
      if (note && rect && pointerOverBin(event.clientX, event.clientY, rect)) {
        onDelete(note);
      } else if (note) {
        const base = note.layout ?? defaultLayout(notes.indexOf(note));
        onMove(note.id, {
          ...base,
          x: snap(drag.x),
          y: snap(drag.y),
        });
      }
      setDrag(null);
      return;
    }
    if (panning.current?.pointerId === event.pointerId) panning.current = null;
  };

  const startPan = (event: React.PointerEvent) => {
    if (event.target !== event.currentTarget && !(event.target as Element).closest('[data-board-bg]')) {
      return;
    }
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    panning.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      panX: pan.x,
      panY: pan.y,
    };
    setSelectedId(null);
    setPaletteOpen(false);
  };

  const dropAtCentre = () => {
    const layout = defaultLayout(notes.length);
    onCreate({
      ...layout,
      x: snap(-pan.x / zoom + size.w / (2 * zoom) - layout.w / 2),
      y: snap(-pan.y / zoom + size.h / (2 * zoom) - layout.h / 2),
      z: 10 + notes.length,
      tint: customTint,
    });
  };

  const restyle = (patch: Partial<NoteLayout>) => {
    if (!selected) return;
    const base = selected.layout ?? defaultLayout(notes.indexOf(selected));
    const next = { ...base, ...patch };
    onRestyle(selected.id, next);
  };

  const zoomBy = (factor: number) => {
    setZoom((current) => {
      const next = clamp(current * factor, MIN_ZOOM, MAX_ZOOM);
      setPan((panNow) => ({
        x: size.w / 2 - ((size.w / 2 - panNow.x) * next) / current,
        y: size.h / 2 - ((size.h / 2 - panNow.y) * next) / current,
      }));
      return next;
    });
  };

  return (
    <div className="relative">
      <div
        ref={viewportRef}
        onPointerDown={startPan}
        onPointerMove={onPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        className="relative h-[62vh] min-h-[380px] w-full overflow-hidden rounded-[6px] border border-[color:var(--line)] bg-[color:var(--surface-2)] touch-none select-none"
        style={{ cursor: panning.current ? 'grabbing' : 'grab' }}
      >
        {/* the sheet */}
        <div
          data-board-bg
          className="absolute left-0 top-0 origin-top-left"
          style={{
            width: BOARD_W,
            height: BOARD_H,
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
            backgroundImage:
              'radial-gradient(circle at 1px 1px, color-mix(in srgb, var(--ink) 12%, transparent) 1px, transparent 0)',
            backgroundSize: '32px 32px',
          }}
        >
          {visible.shown.map(({ note, layout }) => {
            const dragging = drag?.id === note.id;
            const place = dragging ? { ...layout, x: drag.x, y: drag.y } : layout;
            return (
              <article
                key={note.id}
                onPointerDown={(event) => startNoteDrag(event, note, layout)}
                onDoubleClick={() => onOpen(note)}
                role="button"
                tabIndex={0}
                aria-label={`Sticky: ${note.title || note.body.slice(0, 40) || 'empty scrap'}`}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') onOpen(note);
                  if (event.key === 'Delete' || event.key === 'Backspace') onDelete(note);
                }}
                className={`absolute rounded-[3px] p-3 flex flex-col shadow-[0_2px_10px_-4px_rgba(27,23,18,0.35)] ${
                  dragging ? 'cursor-grabbing' : 'cursor-grab'
                } ${selectedId === note.id ? 'ring-2 ring-[color:var(--accent)]/60' : ''}`}
                style={{
                  left: place.x,
                  top: place.y,
                  width: place.w,
                  height: place.h,
                  zIndex: dragging ? 9999 : place.z,
                  background: place.tint,
                  color: '#2A2620',
                  transform: `rotate(${place.tilt}deg)`,
                  fontFamily: NOTE_FONT_STACKS[place.font],
                  fontSize: place.font === 'hand' ? 20 : 13,
                  lineHeight: place.font === 'hand' ? 1.25 : 1.45,
                  transition: dragging ? 'none' : 'box-shadow 140ms ease-out, transform 140ms ease-out',
                  boxShadow: dragging
                    ? '0 18px 30px -12px rgba(27,23,18,0.45)'
                    : undefined,
                }}
              >
                <span
                  aria-hidden
                  className="absolute -top-[6px] left-1/2 h-3 w-3 -translate-x-1/2 rotate-45"
                  style={{ background: place.tint }}
                />
                {note.title && (
                  <div className="font-semibold leading-tight line-clamp-2 mb-0.5">{note.title}</div>
                )}
                <p className="whitespace-pre-wrap overflow-hidden flex-1">
                  {note.body || 'Empty scrap — double-click to write'}
                </p>
                {(note.book_id || note.page) && (
                  <span className="mt-1 text-[9px] uppercase tracking-[0.12em] opacity-60">
                    {notes[0] && note.page ? `p.${note.page}` : 'pinned'}
                  </span>
                )}
              </article>
            );
          })}
        </div>

        {/* trash: above the sheet, only while dragging */}
        <div
          data-bin
          className={`absolute bottom-3 right-3 z-[10000] grid place-items-center h-14 w-14 rounded-full border transition-colors duration-150 ${
            drag
              ? drag.overBin
                ? 'bg-[color:var(--danger)] text-white border-transparent scale-105'
                : 'bg-[color:var(--surface)] text-[color:var(--ink-soft)] border-[color:var(--line-strong)]'
              : 'bg-[color:var(--surface)]/70 text-[color:var(--ink-mute)] border-[color:var(--line)] opacity-70'
          }`}
          aria-hidden={!drag}
          title="Drag a sticky here to remove it"
        >
          <Trash2 className="w-5 h-5" />
        </div>

        {/* zoom + pan controls */}
        <div className="absolute left-3 bottom-3 z-[10000] flex items-center gap-1 rounded-[4px] border border-[color:var(--line)] bg-[color:var(--surface)]/95 px-1.5 py-1 shadow-sm">
          <button
            type="button"
            onClick={() => zoomBy(0.88)}
            aria-label="Zoom out"
            className="p-1.5 rounded-lg hover:bg-[color:var(--surface-2)]"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <span className="w-11 text-center text-[10px] font-mono text-[color:var(--ink-mute)]">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => zoomBy(1.14)}
            aria-label="Zoom in"
            className="p-1.5 rounded-lg hover:bg-[color:var(--surface-2)]"
          >
            <PlusIcon className="w-3.5 h-3.5" />
          </button>
          <span className="mx-1 h-4 w-px bg-[color:var(--line)]" />
          <button
            type="button"
            onClick={() => {
              setZoom(0.72);
              setPan({ x: 40, y: 20 });
            }}
            aria-label="Reset the view"
            className="p-1.5 rounded-lg hover:bg-[color:var(--surface-2)]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <span className="hidden sm:inline text-[10px] text-[color:var(--ink-mute)] pr-1">
            drag the sheet to pan
          </span>
        </div>

        {notes.length === 0 && (
          <div className="absolute inset-0 grid place-items-center pointer-events-none">
            <p className="text-center text-[12px] text-[color:var(--ink-mute)] max-w-[16rem] leading-relaxed">
              An empty desk. Add a sticky and drag it anywhere — the page will wait.
            </p>
          </div>
        )}
      </div>

      {/* board toolbar: add, and restyle the selected scrap */}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" onClick={dropAtCentre} className="btn-primary !py-2 !text-xs">
          <PlusIcon className="w-3.5 h-3.5" /> Sticky on the desk
        </button>

        <div className="flex items-center gap-1 rounded-[4px] border border-[color:var(--line)] px-1.5 py-1">
          {DEFAULT_TINTS.map((tint) => (
            <button
              key={tint}
              type="button"
              aria-label={`Use ${tint}`}
              onClick={() => {
                setCustomTint(tint);
                if (selected) restyle({ tint });
              }}
              className="h-5 w-5 rounded-[3px] border border-black/10"
              style={{ background: tint }}
            />
          ))}
          <label className="ml-1 inline-flex items-center gap-1 text-[10px] text-[color:var(--ink-mute)] cursor-pointer">
            <input
              type="color"
              value={selected?.layout?.tint ?? customTint}
              onChange={(event) => {
                setCustomTint(event.target.value);
                if (selected) restyle({ tint: event.target.value });
              }}
              className="h-5 w-5 cursor-pointer rounded border border-[color:var(--line)] bg-transparent p-0"
              aria-label="Pick any colour"
            />
            any colour
          </label>
        </div>

        {selected && (
          <>
            <div className="flex items-center gap-1 rounded-[4px] border border-[color:var(--line)] px-1 py-1">
              {(
                [
                  ['hand', Hand, 'Handwriting'],
                  ['serif', Type, 'Serif'],
                  ['sans', Move, 'Sans'],
                ] as const
              ).map(([font, Icon, label]) => (
                <button
                  key={font}
                  type="button"
                  onClick={() => restyle({ font: font as NoteFont })}
                  aria-label={label}
                  aria-pressed={(selected.layout?.font ?? 'hand') === font}
                  className={`p-1.5 rounded-lg ${
                    (selected.layout?.font ?? 'hand') === font
                      ? 'bg-[color:var(--accent-soft)]'
                      : 'hover:bg-[color:var(--surface-2)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => onOpen(selected)}
              className="btn-ghost !py-1.5 !text-[11px] border border-[color:var(--line)]"
            >
              Edit text
            </button>
            <button
              type="button"
              onClick={() => restyle({ z: (selected.layout?.z ?? 10) + 1 })}
              className="btn-ghost !py-1.5 !text-[11px] border border-[color:var(--line)]"
            >
              Bring to front
            </button>
            <button
              type="button"
              onClick={() => setPaletteOpen((open) => !open)}
              className="btn-ghost !py-1.5 !text-[11px] border border-[color:var(--line)]"
              aria-expanded={paletteOpen}
            >
              Colour
            </button>
            {paletteOpen && (
              <label className="inline-flex items-center gap-2 rounded-[4px] border border-[color:var(--line)] px-2 py-1 text-[10px]">
                <input
                  type="color"
                  value={selected.layout?.tint ?? '#F6E7B4'}
                  onChange={(event) => restyle({ tint: event.target.value })}
                  className="h-6 w-6 rounded border border-[color:var(--line)] bg-transparent p-0"
                />
                <input
                  type="text"
                  value={selected.layout?.tint ?? '#F6E7B4'}
                  onChange={(event) => restyle({ tint: event.target.value })}
                  className="w-20 rounded border border-[color:var(--line)] bg-[color:var(--surface)] px-1.5 py-1 font-mono"
                  aria-label="Hex colour"
                />
                <button type="button" onClick={() => setPaletteOpen(false)} aria-label="Close">
                  <X className="w-3 h-3" />
                </button>
              </label>
            )}
            <button
              type="button"
              onClick={() => onDelete(selected)}
              className="btn-ghost !py-1.5 !text-[11px] border border-[color:var(--line)] text-signal-danger"
            >
              <Trash2 className="w-3 h-3" /> Bin it
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function snap(value: number): number {
  return Math.round(value / SNAP) * SNAP;
}

function pointerOverBin(clientX: number, clientY: number, viewport: DOMRect): boolean {
  const bin = document.querySelector('[data-bin]');
  if (!bin) return false;
  const rect = bin.getBoundingClientRect();
  const within = (x: number, y: number) =>
    x >= rect.left - 6 && x <= rect.right + 6 && y >= rect.top - 6 && y <= rect.bottom + 6;
  if (within(clientX, clientY)) return true;
  // Touch: the finger hides the bin, so drop near the corner counts too.
  return (
    clientX >= viewport.right - 110 &&
    clientX <= viewport.right &&
    clientY >= viewport.bottom - 190 &&
    clientY <= viewport.bottom
  );
}
