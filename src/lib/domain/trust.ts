import type { ReadingSession } from '../types';
/**
 * Booklit Trust Score scale.
 *
 * Booklit rates reading honesty on a fine-grained 1000-point "Honest Rate" scale
 * (0–1000) instead of a coarse 0–100 score. The verification engine still reasons
 * internally on a 0–100 percentage, then projects the final value onto the
 * 1000-point scale so readers can see meaningful differences (e.g. 902 vs 918).
 */

export const TRUST_SCALE_MAX = 1000;
export const TRUST_SCALE_MARKER = 1000;

/** Project an internal 0–100 trust percentage onto the 0–1000 Honest Rate scale. */
export function toTrustScale(percent: number): number {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  return Math.round(clamped * 10);
}

/** Convert a 0–1000 Honest Rate score back to a 0–100 percentage for math. */
export function toTrustPercent(score: number): number {
  return Math.round((normalizeTrustScore(score) / TRUST_SCALE_MAX) * 1000) / 10;
}

/**
 * Normalize stored trust values. Sessions recorded before the 1000-point scale
 * shipped carry a 0–100 value; those are lifted onto the new scale so history,
 * badges, and leaderboards stay consistent.
 */
export function normalizeTrustScore(score: number, scale?: number | null): number {
  if (!Number.isFinite(score) || score <= 0) return 0;
  if (scale === TRUST_SCALE_MARKER) {
    return Math.min(TRUST_SCALE_MAX, Math.round(score));
  }
  if (score <= 100) return toTrustScale(score);
  return Math.min(TRUST_SCALE_MAX, Math.round(score));
}

export function clampTrustScore(score: number): number {
  if (!Number.isFinite(score)) return TRUST_SCALE_MAX;
  return Math.max(0, Math.min(TRUST_SCALE_MAX, Math.round(score)));
}


/**
 * One honesty number, every surface.
 *
 * The session scorer answers "was this session believable?". This answers "how
 * believable is this reader?" — and it is the number printed on the website, in
 * the Android app and on Windows, so it has to be computed in exactly one place.
 *
 * Three rules keep it from being decorative:
 *  - recent sessions weigh more (30-day half-life), so a reader cannot coast on
 *    last year's clean record;
 *  - every session counts, not just the verified ones: an unflagged but
 *    unverified log still pulls the average toward its own score;
 *  - an active strike costs 90 points on its own, on top of whatever the
 *    flagged sessions already removed. A strike is meant to be felt.
 */
export interface HonestyBreakdown {
  /** 0–1000. */
  score: number;
  /** Weighted mean of the session scores, before strikes. */
  base: number;
  /** Points removed for active strikes. */
  strikePenalty: number;
  /** Sessions that went into the number. */
  sampleSize: number;
  /** True when there is nothing to average yet. */
  isFresh: boolean;
}

export function computeReaderHonesty(input: {
  sessions: Array<
    Pick<ReadingSession, 'verified' | 'strike_issued' | 'trust_score' | 'trust_scale' | 'ended_at'>
  >;
  strikeCount?: number;
  now?: Date;
  windowSize?: number;
}): HonestyBreakdown {
  const now = (input.now ?? new Date()).getTime();
  const windowSize = input.windowSize ?? 40;
  const recent = input.sessions
    .slice()
    .sort((a, b) => new Date(b.ended_at).getTime() - new Date(a.ended_at).getTime())
    .slice(0, windowSize);

  if (recent.length === 0) {
    return { score: 1000, base: 1000, strikePenalty: 0, sampleSize: 0, isFresh: true };
  }

  let weightSum = 0;
  let scoreSum = 0;
  for (const session of recent) {
    const ageDays = Math.max(
      0,
      (now - new Date(session.ended_at).getTime()) / 86_400_000
    );
    const weight = Math.pow(0.5, ageDays / 30);
    weightSum += weight;
    scoreSum += normalizeTrustScore(session.trust_score, session.trust_scale) * weight;
  }

  const base = Math.round(scoreSum / Math.max(0.0001, weightSum));
  const strikePenalty = Math.min(360, Math.max(0, input.strikeCount ?? 0) * 90);
  const score = Math.max(0, Math.min(TRUST_SCALE_MAX, base - strikePenalty));

  return {
    score,
    base,
    strikePenalty,
    sampleSize: recent.length,
    isFresh: false,
  };
}

/** How far a single session moved the reader's honesty number, in points. */
export function honestyDelta(before: HonestyBreakdown, after: HonestyBreakdown): number {
  return after.score - before.score;
}

export type TrustTone = 'emerald' | 'lime' | 'amber' | 'rose';

export function trustTone(score: number): TrustTone {
  const value = normalizeTrustScore(score);
  if (value >= 900) return 'emerald';
  if (value >= 750) return 'lime';
  if (value >= 580) return 'amber';
  return 'rose';
}

export function formatTrust(score: number): string {
  return `${normalizeTrustScore(score)}/1000`;
}
