'use client';

import React, { useEffect, useRef, useState } from 'react';

/**
 * The motion language of the ledger.
 *
 * Four motifs, drawn from bookbinding rather than from dashboards:
 *   ink    — a rule fills, nib first; nothing snaps into place
 *   thread — a streak is stitched, one knot per day, never a tally mark
 *   stamp  — verification lands with weight and leaves a faint bloom
 *   leaf   — pages turn; a section settles like paper
 *
 * All of it is CSS, all of it is cancelled by prefers-reduced-motion, and none
 * of it carries meaning the static page does not already state.
 */

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return reduced;
}

/** A ruled progress line that fills with ink, nib first. */
export function InkRule({
  pct,
  className = '',
  thickness = 9,
  ticks = true,
  tone = 'accent',
  delay = 120,
  label = 'Reading progress',
}: {
  pct: number;
  className?: string;
  thickness?: number;
  ticks?: boolean;
  tone?: 'accent' | 'paper';
  delay?: number;
  label?: string;
}) {
  const reduced = useReducedMotion();
  const target = Math.max(0, Math.min(100, pct));
  const [filled, setFilled] = useState(reduced ? target : 0);

  useEffect(() => {
    if (reduced) {
      setFilled(target);
      return;
    }
    const t = window.setTimeout(() => setFilled(target), delay);
    return () => window.clearTimeout(t);
  }, [target, reduced, delay]);

  return (
    <div
      className={`relative overflow-hidden border ${
        tone === 'paper'
          ? 'border-[color:var(--paper)]/35'
          : 'border-[color:var(--rule-strong)] bg-[color:var(--sheet-2)]'
      } ${className}`}
      style={{ height: thickness }}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={target}
    >
      <div
        className={`absolute inset-y-0 left-0 ${
          tone === 'paper' ? 'bg-[color:var(--paper)]' : 'bg-[color:var(--accent)]'
        }`}
        style={{
          width: `${filled}%`,
          transition: reduced ? 'none' : 'width 900ms cubic-bezier(0.16, 0.84, 0.3, 1)',
        }}
      />
      {ticks && (
        <div
          className="absolute inset-0 opacity-45"
          aria-hidden="true"
          style={{
            backgroundImage: `repeating-linear-gradient(to right, transparent 0 calc(5% - 1px), ${
              tone === 'paper' ? 'var(--paper)' : 'var(--ink)'
            } calc(5% - 1px) 5%)`,
          }}
        />
      )}
      {filled > 0 && (
        <span
          className="ink-nib"
          aria-hidden="true"
          style={{
            left: `calc(${filled}% - 1px)`,
            backgroundColor: tone === 'paper' ? 'var(--paper)' : 'var(--accent-deep)',
            transition: reduced ? 'none' : 'left 900ms cubic-bezier(0.16, 0.84, 0.3, 1)',
          }}
        />
      )}
    </div>
  );
}

/**
 * A streak, bound like a spine: one knot per day on a stitched thread.
 * Deliberately not tally marks — nothing here counts in fives.
 */
export function StreakThread({
  days,
  labels,
  titles,
  compact = false,
  tone = 'ink',
}: {
  days: boolean[];
  labels?: string[];
  titles?: string[];
  compact?: boolean;
  tone?: 'ink' | 'paper';
}) {
  const reduced = useReducedMotion();
  const onPaper = tone === 'paper';
  const threadColor = onPaper
    ? 'color-mix(in srgb, var(--paper) 42%, transparent)'
    : 'var(--rule-strong)';
  const knotColor = onPaper ? 'var(--paper)' : 'var(--accent)';
  const emptyColor = onPaper
    ? 'color-mix(in srgb, var(--paper) 45%, transparent)'
    : 'var(--rule-strong)';
  const labelColor = onPaper ? 'color-mix(in srgb, var(--paper) 60%, transparent)' : 'var(--ink-mute)';
  const width = 210;
  const height = compact ? 30 : 40;
  const n = days.length;
  const step = (width - 16) / Math.max(1, n - 1);
  const y = height / 2;
  const points = days.map((_, i) => ({ x: 8 + i * step, y: y + Math.sin(i * 0.9) * 2.2 }));
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-auto"
      role="img"
      aria-label={`Streak: ${days.filter(Boolean).length} of the last ${n} days`}
    >
      <path
        d={path}
        fill="none"
        stroke={threadColor}
        strokeWidth="1.1"
        strokeLinecap="round"
        strokeDasharray="2.5 2.5"
        pathLength={1}
        className={reduced ? undefined : 'thread-draw'}
      />
      {points.map((p, i) => {
        const read = days[i];
        const isToday = i === n - 1;
        return (
          <g
            key={i}
            className={reduced ? undefined : 'knot-in'}
            style={{ animationDelay: `${240 + i * 45}ms` }}
          >
            {titles?.[i] && <title>{titles[i]}</title>}
            {read ? (
              <circle cx={p.x} cy={p.y} r={isToday ? 5 : 3.8} fill={knotColor} />
            ) : isToday ? (
              <circle
                cx={p.x}
                cy={p.y}
                r={5}
                fill="none"
                stroke={knotColor}
                strokeWidth="1.4"
                strokeDasharray="2.4 2.4"
              />
            ) : (
              <circle cx={p.x} cy={p.y} r={2.4} fill="none" stroke={emptyColor} strokeWidth="1" />
            )}
            {read && isToday && (
              <circle
                cx={p.x}
                cy={p.y}
                r={9}
                fill="none"
                stroke={knotColor}
                strokeWidth="0.8"
                opacity="0.4"
              />
            )}
          </g>
        );
      })}
      {labels && !compact && (
        <>
          {labels.map((label, i) => (
            <text
              key={`${label}-${i}`}
              x={points[i].x}
              y={height - 2}
              textAnchor="middle"
              fontSize="6.5"
              fill={labelColor}
              fontFamily="ui-monospace, monospace"
            >
              {label}
            </text>
          ))}
        </>
      )}
    </svg>
  );
}

/** A rubber seal that presses onto the page with a faint ink bloom. */
export function StampSeal({
  tone = 'accent',
  top,
  main,
  bottom,
  className = '',
}: {
  tone?: 'accent' | 'danger';
  top: string;
  main: React.ReactNode;
  bottom: string;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const color = tone === 'danger' ? 'var(--danger)' : 'var(--accent)';
  return (
    <div
      className={`relative inline-grid place-items-center w-[104px] h-[104px] rounded-full ${className}`}
      style={{
        border: `2px solid ${color}`,
        boxShadow: `inset 0 0 0 3px var(--sheet), inset 0 0 0 4px ${color}`,
        color,
        transform: 'rotate(-4deg)',
        animation: reduced ? undefined : 'stamp-press 520ms cubic-bezier(0.16,0.84,0.3,1) both',
      }}
      role="img"
      aria-label={`${top} ${bottom}`}
    >
      <div className="text-center leading-none px-2">
        <div className="font-mono text-[7.5px] uppercase tracking-[0.16em] opacity-80">{top}</div>
        <div className="font-display text-[26px] font-semibold my-1 tabular-nums">{main}</div>
        <div className="font-mono text-[7px] uppercase tracking-[0.16em] opacity-80">{bottom}</div>
      </div>
      {!reduced && (
        <span className="seal-bloom" aria-hidden="true" style={{ borderColor: color }} />
      )}
    </div>
  );
}

/** A number that turns like a page number when its value changes. */
export function FlipNumber({
  value,
  className = '',
  suffix,
}: {
  value: React.ReactNode;
  className?: string;
  suffix?: React.ReactNode;
}) {
  const reduced = useReducedMotion();
  const [display, setDisplay] = useState(value);
  const [turn, setTurn] = useState(0);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      setDisplay(value);
      return;
    }
    setDisplay(value);
    setTurn((t) => t + 1);
  }, [value]);

  return (
    <span className={`inline-flex items-baseline ${className}`}>
      <span key={turn} className={reduced ? undefined : 'page-number'}>
        {display}
      </span>
      {suffix}
    </span>
  );
}
