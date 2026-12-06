'use client';

import React from 'react';
import { Book, GENRE_META } from '@/lib/types';

/**
 * Covers are cloth-bound, not gradients. Two bindings (spruce cloth, ink cloth)
 * plus five rule patterns, chosen by a hash of the title, give every book a
 * distinct cover while staying inside the three-colour palette.
 */
const BINDINGS = [
  { cloth: 'var(--accent-deep)', ink: '#FBF7EF', rule: 'rgba(251,247,239,0.55)' },
  { cloth: '#1B1712', ink: '#F2EADC', rule: 'rgba(242,234,220,0.5)' },
  { cloth: 'var(--accent)', ink: '#FBF7EF', rule: 'rgba(251,247,239,0.6)' },
];

const RULES = ['single', 'double', 'dotted', 'corner', 'band'] as const;

function hashTitle(title: string): number {
  let h = 0;
  for (let i = 0; i < title.length; i++) {
    h = (h * 31 + title.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function BookCoverArt({
  book,
  size = 'md',
}: {
  book: Pick<Book, 'title' | 'author' | 'genre' | 'difficulty_band'>;
  size?: 'sm' | 'md' | 'lg';
}) {
  const seed = hashTitle(book.title);
  const binding = BINDINGS[seed % BINDINGS.length];
  const rule = RULES[Math.floor(seed / 3) % RULES.length];
  const primaryGenre = book.genre[0] ?? 'general_nonfiction';
  const genreLabel = GENRE_META[primaryGenre]?.label ?? 'Book';

  const dims =
    size === 'sm'
      ? 'w-12 h-16 p-1.5 text-[9px]'
      : size === 'lg'
        ? 'w-28 h-40 p-3.5 text-xs'
        : 'w-20 h-28 p-2.5 text-[10px]';

  return (
    <div
      className={`relative shrink-0 rounded-r-[4px] rounded-l-[2px] overflow-hidden select-none flex flex-col justify-between ${dims}`}
      style={{
        backgroundColor: binding.cloth,
        color: binding.ink,
        boxShadow: '0 1px 2px rgba(27,23,18,0.18), inset -2px 0 0 rgba(0,0,0,0.22)',
      }}
    >
      {/* Cloth spine: two creases, no glow */}
      <div className="absolute inset-y-0 left-0 w-[5px] bg-black/25" />
      <div
        className="absolute inset-y-0 left-[5px] w-px"
        style={{ backgroundColor: 'rgba(255,255,255,0.14)' }}
      />

      {/* Printed rule, one of five press ornaments */}
      {rule === 'single' && (
        <div
          className="absolute left-2.5 right-2.5 top-[38%] h-px"
          style={{ backgroundColor: binding.rule }}
        />
      )}
      {rule === 'double' && (
        <>
          <div
            className="absolute left-2.5 right-2.5 top-[34%] h-px"
            style={{ backgroundColor: binding.rule }}
          />
          <div
            className="absolute left-2.5 right-2.5 top-[calc(34%+3px)] h-px opacity-60"
            style={{ backgroundColor: binding.rule }}
          />
        </>
      )}
      {rule === 'dotted' && (
        <div
          className="absolute left-2.5 right-2.5 top-[36%] h-px opacity-70"
          style={{
            backgroundImage: `repeating-linear-gradient(to right, ${binding.rule} 0 2px, transparent 2px 5px)`,
          }}
        />
      )}
      {rule === 'corner' && (
        <div
          className="absolute left-2.5 top-2 w-3 h-3 border-l border-t"
          style={{ borderColor: binding.rule }}
        />
      )}
      {rule === 'band' && (
        <div
          className="absolute left-0 right-0 top-[32%] h-[7px] opacity-25"
          style={{ backgroundColor: binding.ink }}
        />
      )}

      <div className="relative pl-2">
        <div
          className="uppercase tracking-[0.16em] text-[7px] truncate opacity-80"
          style={{ color: binding.ink }}
        >
          {size === 'sm' ? '' : genreLabel.split(' ')[0]}
        </div>
        <div
          className={`mt-1 leading-snug font-semibold ${
            size === 'sm' ? 'line-clamp-2 text-[9px]' : 'line-clamp-3'
          }`}
          style={{
            color: binding.ink,
            fontFamily: "Fraunces Variable, Fraunces, Georgia, serif",
            letterSpacing: '-0.01em',
          }}
        >
          {book.title}
        </div>
      </div>

      {size !== 'sm' && (
        <div
          className="relative pl-2 pt-1 flex items-center justify-between gap-1 text-[9px] border-t"
          style={{ borderColor: binding.rule, color: binding.ink, opacity: 0.85 }}
        >
          <span className="truncate">{book.author.split('(')[0].trim()}</span>
          <span className="font-mono text-[8px] tabular-nums">D{book.difficulty_band}</span>
        </div>
      )}
    </div>
  );
}
