'use client';

import React from 'react';
import { journeyFor, streakShelves } from '@/lib/domain/journey';

/**
 * A streak, drawn as a shelf.
 *
 * Booklit does not use tally marks, and a flame is a generic app's idea of a
 * habit. A shelf of books is what a reading habit actually looks like: one book
 * per day read, a gap where a day was missed, and a second shelf when the first
 * fills up.
 *
 * Spine shapes come from the shared rules, so this is the same shelf the Android
 * and Windows clients draw.
 */
export function StreakShelf({
  streakDays,
  compact = false,
}: {
  streakDays: number;
  compact?: boolean;
}) {
  const shelves = streakShelves(streakDays);

  return (
    <div className="w-full">
      <div className="space-y-1.5">
        {shelves.rows.map((row, rowIndex) => (
          <div key={rowIndex} className="relative">
            <div className="flex items-end gap-[2px] h-[58px] px-1">
              {row.map((book, index) => (
                <div
                  key={index}
                  aria-hidden
                  className="rounded-[1.5px] origin-bottom transition-colors"
                  style={{
                    width: `${book.width * 0.62}px`,
                    height: `${book.height * 0.58}px`,
                    transform: `rotate(${book.lean * 0.8}deg)`,
                    backgroundColor: book.filled
                      ? `var(--spine-${(rowIndex * 12 + index) % 6})`
                      : 'transparent',
                    border: book.filled ? 'none' : '1px dashed var(--line)',
                    opacity: book.filled ? 1 : 0.55,
                    boxShadow: book.filled ? 'inset 0 1px 0 rgba(255,255,255,0.18)' : 'none',
                  }}
                />
              ))}
            </div>
            <div className="h-[2px] rounded-full bg-[color:var(--ink)] opacity-25" />
          </div>
        ))}
      </div>
      {!compact && (
        <p className="mt-2 text-[11px] text-[color:var(--ink-mute)] leading-snug">
          {streakDays <= 0
            ? 'Log one verified session and a book appears here.'
            : shelves.uncounted > 0
              ? `${shelves.uncounted} more days not drawn — the shelf has limits, the reading does not.`
              : 'One book per day you actually read.'}
        </p>
      )}
    </div>
  );
}

/**
 * The Journey, on one line: the title held, and what the next one costs in
 * verified work rather than in hours logged.
 */
export function JourneyLine({
  verifiedSessions,
  booksFinished,
}: {
  verifiedSessions: number;
  booksFinished: number;
}) {
  const journey = journeyFor({ verifiedSessions, booksFinished });
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[10px] uppercase tracking-[0.12em] font-semibold text-[color:var(--ink-mute)]">
          Reader’s Journey
        </span>
        <span className="text-[10px] text-[color:var(--ink-mute)] tabular-nums">
          {journey.points} pts
        </span>
      </div>
      <div className="font-display text-[15px] font-semibold leading-tight mt-0.5 truncate">
        {journey.level.label}
      </div>
      <div className="mt-1 h-[4px] rounded-full bg-[color:var(--surface-2)] overflow-hidden">
        <div
          className="h-full rounded-full"
          style={{ width: `${Math.round(journey.progress * 100)}%`, backgroundColor: 'var(--accent)' }}
        />
      </div>
      <div className="text-[10.5px] text-[color:var(--ink-soft)] mt-1 leading-snug">
        {journey.next
          ? `${journey.toNext} points to ${journey.next.label} · verified reading only`
          : 'Top of the ladder. Keep the shelf tidy.'}
      </div>
    </div>
  );
}
