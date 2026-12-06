'use client';

import React from 'react';
import { ArrowRight, BookMarked, Feather, Lock, Sparkles, Users } from 'lucide-react';
import { useBooklit } from '@/context/BooklitContext';

const COPY: Record<
  string,
  { title: string; hand: string; lines: string[]; reason: string }
> = {
  social: {
    title: 'The feed needs a name to put on the door',
    hand: 'reading is better in company',
    lines: [
      'See what readers you match with are finishing',
      'This (follow) readers so their streaks appear here',
      'Sparks, replies and shared shelves',
    ],
    reason: 'The feed is where other readers are. Add a name and it opens.',
  },
  challenges: {
    title: 'The arena keeps score across accounts',
    hand: 'prove it against someone',
    lines: [
      'Join reading challenges with a deadline and a finish line',
      'Duel another reader page for page',
      'Streaks are checked by the server, so they travel with you',
    ],
    reason: 'Challenges compare real people — that needs an account.',
  },
  live_watch: {
    title: 'Live rooms are shared rooms',
    hand: 'two readers, one clock',
    lines: [
      'Read alongside another reader in real time',
      'Camera-verified session checks',
      'Progress that both sides can trust',
    ],
    reason: 'Live rooms need two accounts. Yours is one.',
  },
  search: {
    title: 'Search reaches past this device',
    hand: 'the whole catalogue, not just your shelf',
    lines: [
      'Look up any book and pull its pages, genre and difficulty',
      'Suggestions that learn from what you finish',
      'Your shelf backed up, not stranded in one browser',
    ],
    reason: 'Online book search runs on the server. Sign in to reach it.',
  },
};

export function GuestGate({ scope }: { scope: 'social' | 'challenges' | 'live_watch' | 'search' }) {
  const { promptForAccount, setActiveView, books } = useBooklit();
  const copy = COPY[scope];
  const Icon = scope === 'social' ? Users : scope === 'challenges' ? Sparkles : scope === 'search' ? BookMarked : Feather;

  return (
    <div className="relative overflow-hidden rounded-[22px] card-paper-lift px-5 py-7 sm:px-9 sm:py-9 min-w-0">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-10 -top-10 w-44 h-44 rounded-full opacity-[0.07]"
        style={{ background: 'radial-gradient(circle, var(--ink) 0%, transparent 70%)' }}
      />
      <div className="flex flex-col sm:flex-row sm:items-start gap-5">
        <div className="shrink-0 grid place-items-center w-14 h-14 rounded-2xl border border-[color:var(--line)] bg-[color:var(--paper)] shadow-[inset_0_1px_0_rgba(255,255,255,0.6)]">
          <Icon className="w-6 h-6 text-[color:var(--accent)]" strokeWidth={1.6} />
        </div>

        <div className="min-w-0 flex-1">
          <div className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--ink-mute)]">
            <Lock className="w-3 h-3" /> Account needed
          </div>
          <h2 className="font-display text-[22px] sm:text-2xl font-semibold tracking-tight leading-snug mt-1.5 text-balance">
            {copy.title}
          </h2>
          <p className="hand text-lg text-[color:var(--ink-soft)] mt-1 -rotate-[0.5deg]">{copy.hand}</p>

          <ul className="mt-4 space-y-1.5">
            {copy.lines.map((line) => (
              <li key={line} className="flex items-start gap-2 text-[13px] text-[color:var(--ink-soft)]">
                <span className="mt-[7px] w-1.5 h-1.5 rounded-full bg-[color:var(--accent)] shrink-0" />
                <span className="min-w-0">{line}</span>
              </li>
            ))}
          </ul>

          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => promptForAccount(copy.reason)}
              className="btn-ink !text-[13px]"
            >
              Create an account
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setActiveView('dashboard')}
              className="btn-ghost !text-[13px]"
            >
              Keep reading on this device
            </button>
          </div>

          <p className="mt-3 text-[11px] text-[color:var(--ink-mute)] leading-relaxed">
            {books.length > 0
              ? `Your ${books.length} ${books.length === 1 ? 'book is' : 'books are'} saved on this device and move onto the account the moment you make one.`
              : 'Nothing you have logged so far is lost — a new account takes the local shelf with it.'}
          </p>
        </div>
      </div>
    </div>
  );
}
