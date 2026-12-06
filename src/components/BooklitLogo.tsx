'use client';

import React from 'react';

/**
 * Booklit mark: an open book with a rising flame — three colours, no gradients.
 *
 * Paper ground, ink pages, spruce flame. The same geometry drives
 * `scripts/generate-icons.py`, so the SVG in the header, the PWA icon on an
 * iPhone home screen, the Android adaptive icon and the Windows tile are all the
 * same drawing rather than four approximations of it.
 */
export function BooklitLogo({
  size = 'md',
  showWordmark = true,
}: {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
}) {
  const iconDims = size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-12 h-12' : 'w-9 h-9';
  const textClass = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg';

  return (
    <div className="inline-flex items-center gap-2.5 select-none shrink-0">
      <svg
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${iconDims} shrink-0`}
        role="img"
        aria-label="Booklit"
      >
        {/* Paper ground — visible on both themes, because it is the brand sheet */}
        <rect width="64" height="64" rx="15" fill="#FBF7EF" />
        <rect
          x="0.75"
          y="0.75"
          width="62.5"
          height="62.5"
          rx="14.5"
          stroke="#1B1712"
          strokeOpacity="0.08"
          strokeWidth="1.5"
        />

        {/* Open book: two ink pages meeting at the spine */}
        <path d="M31 26.5 9 31.5v17.5l22-4z" fill="#1B1712" />
        <path d="M33 26.5 55 31.5v17.5l-22-4z" fill="#1B1712" />

        {/* Rising reading flame, notched with paper so it reads at 16 px */}
        <path
          d="M32 5l1.8 6 2.8 3.4 2.8 4.2-.4 4.6-3.8 3.4h-6.4l-3.8-3.4-.4-4.6 2.8-4.2 2.8-3.4z"
          fill="#2F6B57"
        />
        <path d="M32 15.4l1 3.2 1 2v1.8l-2 1.4-2-1.4v-1.8l1-2z" fill="#FBF7EF" />
      </svg>

      {showWordmark && (
        <span className={`font-display font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 ${textClass}`}>
          Book<span className="text-[color:var(--accent)]">lit</span>
        </span>
      )}
    </div>
  );
}
