'use client';

import React from 'react';

/**
 * Layout primitives for the reading-room interface.
 *
 * Every screen is a spread: a folio line, a title block, then panels of ruled
 * content. These primitives keep that grammar identical everywhere, so a view
 * only decides what its content is — never how a page begins or how a panel is
 * headed.
 */

export function PageHeader({
  folio,
  kicker,
  title,
  lede,
  actions,
}: {
  folio?: string;
  kicker?: string;
  title: React.ReactNode;
  lede?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <header className="pb-6 border-b border-[color:var(--rule-strong)]">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            {folio && (
              <span className="font-mono text-[10px] tabular-nums text-[color:var(--accent)]">
                {folio}
              </span>
            )}
            {kicker && (
              <span className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-[color:var(--ink-mute)]">
                {kicker}
              </span>
            )}
          </div>
          <h1 className="page-title mt-1.5">{title}</h1>
          {lede && <p className="page-lede mt-1.5 max-w-2xl">{lede}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
      </div>
    </header>
  );
}

export function Panel({
  title,
  aside,
  children,
  className = '',
  bodyClassName = '',
}: {
  title?: React.ReactNode;
  aside?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={`card-paper min-w-0 ${className}`}>
      {(title || aside) && (
        <div className="flex items-center justify-between gap-3 px-5 pt-3.5 pb-2.5 border-b border-[color:var(--rule)]">
          <h2 className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.18em] text-[color:var(--ink-mute)]">
            {title}
          </h2>
          {aside}
        </div>
      )}
      <div className={bodyClassName || 'p-5'}>{children}</div>
    </section>
  );
}

export function Empty({
  icon,
  title,
  note,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  note?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="empty-sheet px-6 py-10 text-center">
      {icon && (
        <div className="flex justify-center mb-2.5 text-[color:var(--accent)]">{icon}</div>
      )}
      <p className="font-display text-[18px] font-semibold">{title}</p>
      {note && <p className="hand mt-1 text-[18px]">{note}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function StatStrip({
  items,
}: {
  items: Array<{ label: string; value: React.ReactNode; hint?: string; accent?: boolean }>;
}) {
  return (
    <dl className="grid grid-cols-2 md:grid-cols-4 border border-[color:var(--rule)] bg-[color:var(--sheet)] rounded-[6px] divide-x divide-y md:divide-y-0 divide-[color:var(--rule)] shadow-paper">
      {items.map((item) => (
        <div key={item.label} className="px-4 py-3 min-w-0">
          <dt className="font-mono text-[9px] uppercase tracking-[0.14em] text-[color:var(--ink-mute)] truncate">
            {item.label}
          </dt>
          <dd
            className={`mt-1 font-display text-[22px] font-semibold leading-none tnum ${
              item.accent ? 'text-[color:var(--accent)]' : ''
            }`}
          >
            {item.value}
          </dd>
          {item.hint && (
            <span className="mt-1 block text-[10px] text-[color:var(--ink-mute)]">{item.hint}</span>
          )}
        </div>
      ))}
    </dl>
  );
}

/** A ruled table header used by the register-style views. */
export function TableHead({ children }: { children: React.ReactNode }) {
  return (
    <div className="hidden md:grid items-center gap-3 px-4 py-2 border-b border-[color:var(--rule-strong)] font-mono text-[9px] uppercase tracking-[0.14em] text-[color:var(--ink-mute)]">
      {children}
    </div>
  );
}
