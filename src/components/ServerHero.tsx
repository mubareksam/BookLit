import React from 'react';
import Link from 'next/link';

/**
 * The landing copy, in the server-rendered HTML.
 *
 * A free instance can take half a minute to wake, and until v1.4 a visitor met a
 * blank page during that time — the value proposition arrived only after the JS
 * bundle had run. This block is static markup, so the tagline, the promise and
 * the way in exist in the first byte and are readable without JavaScript.
 *
 * Two rules keep it honest:
 *   · the text is identical to the interactive hero (no cloaking for crawlers);
 *   · the app removes it as soon as the client takes over, so nobody sees two
 *     landing pages.
 */
export function ServerHero() {
  return (
    <section
      id="booklit-ssr-hero"
      className="w-full max-w-6xl mx-auto px-5 pt-[calc(env(safe-area-inset-top)+2rem)] pb-10"
      aria-label="About Booklit"
    >
      <p className="inline-flex items-center gap-2 chip-accent !px-3 !py-1 text-[11px] font-semibold">
        Verified reading
      </p>
      <h1 className="mt-4 font-display text-4xl sm:text-5xl font-semibold leading-[1.05] text-balance">
        Read for real. <span className="marker">Prove it.</span>
      </h1>
      <p className="mt-3 hand text-xl text-[color:var(--ink-soft)]">
        no screenshots, no shortcuts — just pages turned
      </p>
      <p className="mt-3 max-w-xl text-sm text-[color:var(--ink-soft)] leading-relaxed">
        Booklit is a desk, not a feed: scan the page you are on, keep an honest streak, and read
        alongside people who actually finish books.
      </p>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Link href="/?signup=1" prefetch={false} className="btn-primary">
          Start your honest shelf
        </Link>
        <Link
          href="/?guest=1"
          prefetch={false}
          className="btn-ghost border border-[color:var(--line)] !text-[13px]"
        >
          Look around first — no account
        </Link>
      </div>
      <ul className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-3 text-[11px] text-[color:var(--ink-mute)]">
        <li className="card-paper p-3">
          <span className="block text-[12px] font-semibold text-[color:var(--ink)]">
            Live page scan
          </span>
          Camera only — no gallery uploads.
        </li>
        <li className="card-paper p-3">
          <span className="block text-[12px] font-semibold text-[color:var(--ink)]">
            Sparks &amp; tethers
          </span>
          Endorsements only from readers who read the same book.
        </li>
        <li className="card-paper p-3">
          <span className="block text-[12px] font-semibold text-[color:var(--ink)]">
            Honest score
          </span>
          A 1000-point rating you cannot buy.
        </li>
      </ul>
    </section>
  );
}
