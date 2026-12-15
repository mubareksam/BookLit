/**
 * The E-Reader Seal: what an e-book session can actually prove.
 *
 * Booklit cannot see inside a Kindle. So it does not pretend an e-book session is
 * the same as a camera scan — it asks for the one thing a person reading an
 * e-reader actually produces: **pages turned, in the foreground, at a human
 * pace.**
 *
 * The old flow started a stopwatch and asked, once in a while, "still reading?"
 * with a button. That proves nothing: press Start, put the phone in your pocket,
 * come back an hour later, tap once, and the hour was credited. This module
 * replaces it with four rules that a walker-away fails by construction:
 *
 *   1. **The clock only runs in the foreground.** Time with the app behind
 *      another app, or the screen off, is not reading time. Coverage is measured,
 *      not assumed.
 *   2. **Time lives between page turns.** No turn for a long stretch means that
 *      stretch is not credited. You cannot read a page for forty minutes and you
 *      certainly cannot read nothing for forty minutes.
 *   3. **A page has a floor.** Turns faster than a human can read one page mean
 *      the pages were not read; the session is not sealed.
 *   4. **The words have to change.** Recall anchors — a few words typed from the
 *      page just finished — must differ from page to page. The same sentence
 *      pasted at every checkpoint is the signature of someone not reading.
 *
 * What comes out is *credited seconds*, which is what the caller may claim as
 * reading time. Not the wall clock. Never the wall clock.
 *
 * Pure functions, no I/O: the web client, the Android app and the Windows app all
 * import the same rules, and `scripts/verify-domain.ts` pins them.
 */

export interface PageTurn {
  /** Seconds since the session started, measured by the client's monotonic clock. */
  at: number;
  /** The page the reader says they are on now. */
  page: number;
}

export interface RecallAnchor {
  page: number;
  /** A few words from the page just finished. Not a quote of the whole page. */
  text: string;
  at: number;
}

export interface EreaderSealInput {
  /** Wall-clock seconds the session was open (monotonic elapsed). */
  wallSeconds: number;
  /** Seconds the app was actually in front and the reader present. */
  foregroundSeconds: number;
  startPage: number;
  endPage: number;
  pageTurns: PageTurn[];
  anchors?: RecallAnchor[];
  /** Timed presence probes: asked by the app, answered by turning a page. */
  probes?: { asked: number; passed: number } | null;
  /**
   * How long the book is. Without it a session can claim page 400 of a 250-page
   * book and there is nothing to compare the claim against; with it, a claim past
   * the last page is a fabrication rather than an enthusiasm.
   */
  pageCount?: number | null;
}

export type SealVerdict = 'sealed' | 'thin' | 'reject';

export interface EreaderSeal {
  verdict: SealVerdict;
  /** The only number allowed to become reading minutes. */
  creditedSeconds: number;
  coverage: number;
  turns: number;
  /** Pages the reader claims to have moved through. */
  claimedPages: number;
  medianDwellSeconds: number;
  /** How many turns were too fast to be reading. */
  impossibleTurns: number;
  /** Anchors repeated word-for-word across different pages. */
  repeatedAnchors: number;
  /**
   * Checkpoints that were not words from a page: mashed keys, one letter, a
   * sentence pasted twice. Typing something is not the same as typing the page.
   */
  weakAnchors: number;
  /** A gap in the middle of the session that cannot be reading time. */
  longestGapSeconds: number;
  /**
   * How uneven the page turns were, as a coefficient of variation over the gaps
   * between them. Human reading is lumpy; a generated log is flat.
   */
  cadenceCv: number;
  /** True when the turns were too evenly spaced to have been a person. */
  metronomic: boolean;
  /**
   * A short hash of each recall anchor, so a later session can be checked for a
   * recycled line without keeping the line itself.
   */
  anchorFingerprints: string[];
  reasons: string[];
}

/**
 * The floor for an anchor to count as words from a page. Mirrored in
 * `EreaderSeal.kt` and `EreaderCredit.cs`; `verify-native-apps` compares all
 * three, because a client that accepts what the server refuses is a trap.
 */
export const MIN_ANCHOR_CHARS = 10;
export const MIN_ANCHOR_WORDS = 4;
export const MIN_ANCHOR_LETTERS = 8;
export const MAX_ANCHOR_WORD_LENGTH = 24;
/** Share of the words that must differ: a line of one word repeated is not a page. */
export const MIN_ANCHOR_WORD_SHARE = 0.6;

/** Longest stretch without a page turn that still counts as reading one page. */
export const MAX_DWELL_SECONDS = 15 * 60;
/** Fastest a page can be honestly read, averaged over a session. */
export const MIN_DWELL_SECONDS = 20;
/**
 * Credit after the *last* turn is bounded tighter than a normal page: nobody
 * banks a quarter of an hour by turning one page and walking off.
 */
export const TAIL_DWELL_SECONDS = 6 * 60;
/** A single turn faster than this is a skip, not a page. */
export const IMPOSSIBLE_DWELL_SECONDS = 6;
/** Below this share of foreground time the session is not a session. */
export const MIN_COVERAGE = 0.55;
export const REJECT_COVERAGE = 0.3;
/** Share of claimed pages that must appear as real turns. */
export const MIN_TURN_SHARE = 0.6;
/**
 * A reader's page turns are uneven: a paragraph is short, a page of dialogue is
 * not, the kettle goes on. A *log* of page turns is not uneven — it is written
 * by a loop, so its gaps are identical to the second. With this many gaps and
 * this little variation, the cadence was manufactured.
 */
export const MIN_CADENCE_GAPS = 10;
export const MIN_CADENCE_CV = 0.15;
/** The number of words a recall fingerprint keeps. A fingerprint, not a sentence. */
/**
 * A long e-reader session needs something recalled from it.
 *
 * Page turns prove the page moved; they do not prove anyone read it. Over a
 * three-quarter-hour stretch a scripted scroll looks exactly like reading, and the
 * only evidence that separates them is memory — a line or two from pages the
 * reader has finished. The app asks for words every fourth turn, so two lines in
 * forty-five minutes is a floor no attentive reader notices.
 */
export const LONG_SESSION_SECONDS = 45 * 60;
export const MIN_ANCHORS_LONG_SESSION = 2;

export const ANCHOR_FINGERPRINT_WORDS = 6;

const clamp01 = (value: number): number => {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
};

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/** Words only, for comparing anchors: punctuation differs between devices. */
/**
 * Is this the sort of thing a page actually says?
 *
 * A recall anchor only means anything if it is prose: several words, letters
 * that vary, no single token repeated to fill the box. `asdf asdf asdf asdf` and
 * `zzzzzzzzzzzz` are the shape of a checkpoint answered by someone not holding
 * the book, and an anchor nobody could have read is worth nothing.
 *
 * Deliberately generous — it is a floor, not a spell-checker: it must not punish
 * a reader for typing Amharic, a name, or a line full of punctuation.
 */
export function looksLikeProse(text: string): boolean {
  const key = anchorKey(text);
  if (key.length < MIN_ANCHOR_CHARS) return false;
  const words = key.split(' ').filter((word) => word.length > 0);
  if (words.length < MIN_ANCHOR_WORDS) return false;
  const distinctWords = new Set(words).size;
  if (distinctWords < Math.max(3, Math.ceil(words.length * MIN_ANCHOR_WORD_SHARE))) return false;
  const letters = key.replace(/[^a-z\u1200-\u137f]/g, '');
  if (new Set(letters).size < MIN_ANCHOR_LETTERS) return false;
  if (Math.max(...words.map((word) => word.length)) > MAX_ANCHOR_WORD_LENGTH) return false;
  return true;
}

function anchorKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\u1200-\u137f\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * The credit rule itself, in one place.
 *
 * The verdict and the live counter both need it: a session's minutes are the sum
 * of the stretches between page turns, each capped, the tail after the last turn
 * tighter still, and never more than the app was actually in front. If the reader
 * watches the number as they read, it is this function doing the counting.
 */
export function creditBetweenTurns(
  turns: PageTurn[],
  wallSeconds: number,
  foregroundSeconds: number
): { credited: number; dwells: number[]; impossibleTurns: number; longestGap: number } {
  const ordered = [...turns]
    .filter((turn) => Number.isFinite(turn.at) && turn.at >= 0)
    .sort((a, b) => a.at - b.at)
    .filter((turn, index, all) => index === 0 || turn.at !== all[index - 1].at);

  const wall = Math.max(0, Math.round(wallSeconds || 0));
  const foreground = Math.min(wall, Math.max(0, Math.round(foregroundSeconds || 0)));

  let credited = 0;
  let impossibleTurns = 0;
  const dwells: number[] = [];
  let longestGap = 0;

  for (let i = 0; i < ordered.length; i += 1) {
    const at = ordered[i].at;
    const next =
      i + 1 < ordered.length ? ordered[i + 1].at : Math.min(wall, at + TAIL_DWELL_SECONDS);
    const dwell = Math.max(0, next - at);
    dwells.push(dwell);
    longestGap = Math.max(longestGap, dwell);
    if (dwell < IMPOSSIBLE_DWELL_SECONDS && i + 1 < ordered.length) {
      impossibleTurns += 1;
      continue;
    }
    credited += Math.min(dwell, MAX_DWELL_SECONDS);
  }

  return { credited: Math.min(credited, foreground), dwells, impossibleTurns, longestGap };
}

/**
 * What the reader has earned so far, mid-session. The same rule as the verdict,
 * so the number on screen and the number in the database cannot disagree.
 */
export function creditedSecondsSoFar(
  turns: PageTurn[],
  nowSeconds: number,
  foregroundSeconds: number
): number {
  return creditBetweenTurns(turns, nowSeconds, foregroundSeconds).credited;
}

/**
 * The rhythm of a session: the gaps between one page turn and the next.
 *
 * Returns the coefficient of variation (spread relative to the average). A
 * person reading sits somewhere around 0.3–0.9; a `setInterval` sits at 0. This
 * is deliberately conservative — it needs a dozen gaps before it will call
 * anything regular, because an honest reader occasionally finds a rhythm too.
 */
export function cadenceProfile(turns: PageTurn[]): {
  gaps: number;
  cv: number;
  medianGapSeconds: number;
  metronomic: boolean;
} {
  const ordered = [...turns]
    .filter((turn) => Number.isFinite(turn.at) && turn.at >= 0)
    .sort((a, b) => a.at - b.at);
  const gaps: number[] = [];
  for (let i = 1; i < ordered.length; i += 1) {
    const gap = ordered[i].at - ordered[i - 1].at;
    if (gap > 0) gaps.push(gap);
  }
  if (gaps.length === 0) {
    return { gaps: 0, cv: 1, medianGapSeconds: 0, metronomic: false };
  }
  const mean = gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length;
  const variance = gaps.reduce((sum, gap) => sum + (gap - mean) ** 2, 0) / gaps.length;
  const cv = mean > 0 ? Math.sqrt(variance) / mean : 0;
  return {
    gaps: gaps.length,
    cv: Math.round(cv * 1000) / 1000,
    medianGapSeconds: Math.round(median(gaps)),
    metronomic: gaps.length >= MIN_CADENCE_GAPS && cv < MIN_CADENCE_CV,
  };
}

/**
 * A recall anchor as a short FNV-1a hash of its first few normalised words.
 * Stored on the session instead of the sentence, so Booklit can recognise a
 * line it has already been given without keeping what the reader typed.
 */
export function anchorFingerprint(text: string): string {
  const key = anchorKey(text)
    .split(' ')
    .filter((word) => word.length > 0)
    .slice(0, ANCHOR_FINGERPRINT_WORDS)
    .join(' ');
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/** Fingerprints for the anchors that could actually have come from a page. */
export function anchorFingerprints(anchors: RecallAnchor[]): string[] {
  const prints = anchors
    .filter((anchor) => looksLikeProse(anchor.text))
    .map((anchor) => anchorFingerprint(anchor.text));
  return Array.from(new Set(prints)).slice(0, 12);
}

export function evaluateEreaderSeal(input: EreaderSealInput): EreaderSeal {
  const reasons: string[] = [];
  const wall = Math.max(0, Math.round(input.wallSeconds || 0));
  const foreground = Math.min(wall, Math.max(0, Math.round(input.foregroundSeconds || 0)));
  const coverage = wall === 0 ? 0 : foreground / wall;

  const turns = [...(input.pageTurns ?? [])]
    .filter((turn) => Number.isFinite(turn.at) && turn.at >= 0)
    .sort((a, b) => a.at - b.at)
    .filter((turn, index, all) => index === 0 || turn.at !== all[index - 1].at);

  const claimedPages = Math.max(0, Math.round(input.endPage - input.startPage));

  // --- Time between turns, capped ------------------------------------------
  // A turn starts a stretch of reading; the stretch ends at the next turn, at
  // the wall clock, or at MAX_DWELL — whichever comes first. Nothing between
  // turns has a claim to more than one page's worth of time.
  let credited = 0;
  let impossibleTurns = 0;
  const dwells: number[] = [];
  let longestGap = 0;

  if (turns.length === 0) {
    reasons.push('No page was turned, so no reading time is credited.');
  } else {
    const credit = creditBetweenTurns(turns, wall, foreground);
    credited = credit.credited;
    dwells.push(...credit.dwells);
    impossibleTurns = credit.impossibleTurns;
    longestGap = credit.longestGap;
    reasons.push(`Credited between ${turns.length} page turns, not from the clock.`);
  }

  const medianDwell = Math.round(median(dwells));
  const cadence = cadenceProfile(turns);
  const turnShare = claimedPages > 0 ? Math.min(1, turns.length / claimedPages) : turns.length > 0 ? 1 : 0;

  // --- Recall anchors -------------------------------------------------------
  const submitted = input.anchors ?? [];
  const weakAnchors = submitted.filter((anchor) => !looksLikeProse(anchor.text)).length;
  const anchors = submitted.filter((anchor) => looksLikeProse(anchor.text));
  const byKey = new Map<string, Set<number>>();
  for (const anchor of anchors) {
    const key = anchorKey(anchor.text).split(' ').slice(0, 6).join(' ');
    const pages = byKey.get(key) ?? new Set<number>();
    pages.add(anchor.page);
    byKey.set(key, pages);
  }
  const repeatedAnchors = Array.from(byKey.values()).filter((pages) => pages.size > 1).length;

  // --- Presence probes ------------------------------------------------------
  const probes = input.probes ?? null;
  const probesFailed = Boolean(probes && probes.asked >= 2 && probes.passed < Math.ceil(probes.asked / 2));

  // --- Past the last page ---------------------------------------------------
  // A book has a last page. Claiming to have read beyond it is not a rounding
  // error, an unusual edition or a frontispiece: it is a number that cannot be
  // true, so the seal refuses the session rather than shaving a little off it.
  const pageCount = Math.round(Number(input.pageCount ?? 0));
  const readPastTheEnd =
    pageCount > 0 &&
    (Math.round(input.endPage) > pageCount || claimedPages > pageCount);

  // --- The verdict ----------------------------------------------------------
  let verdict: SealVerdict = 'sealed';

  if (readPastTheEnd) {
    verdict = 'reject';
    reasons.push(
      `The session claims page ${Math.round(input.endPage)} of a ${pageCount}-page book. Nothing is credited for a page that does not exist.`
    );
  } else if (turns.length === 0) {
    verdict = 'reject';
    reasons.push('Nothing was turned: this was the app open, not a book read.');
  } else if (coverage < REJECT_COVERAGE) {
    verdict = 'reject';
    reasons.push(
      `The app was open for ${Math.round(wall / 60)} minutes but in front for ${Math.round(foreground / 60)}.`
    );
  } else if (turnShare < MIN_TURN_SHARE) {
    verdict = 'thin';
    reasons.push(
      `${turns.length} page turns for ${claimedPages} pages claimed — the pages do not add up.`
    );
  } else if (impossibleTurns > Math.max(1, Math.floor(turns.length * 0.25))) {
    verdict = 'thin';
    reasons.push('Pages were turned faster than a page can be read.');
  } else if (medianDwell > 0 && medianDwell < MIN_DWELL_SECONDS) {
    verdict = 'thin';
    reasons.push(`Pages turned every ${medianDwell}s — too fast to be reading.`);
  } else if (cadence.metronomic) {
    verdict = 'thin';
    reasons.push(
      `${cadence.gaps} page turns spaced to within ${Math.round(cadence.cv * 100)}% of each other — that is a timer, not a reader.`
    );
  } else if (repeatedAnchors > 0) {
    verdict = 'thin';
    reasons.push('The same few words were entered on different pages.');
  } else if (weakAnchors >= 2) {
    verdict = 'thin';
    reasons.push('The checkpoints were not words from a page — they were typing.');
  } else if (coverage < MIN_COVERAGE) {
    verdict = 'thin';
    reasons.push(
      `Only ${Math.round(coverage * 100)}% of the session was in the foreground.`
    );
  } else if (probesFailed) {
    verdict = 'thin';
    reasons.push('Timed presence checks were mostly missed.');
  } else if (credited >= LONG_SESSION_SECONDS && anchors.length < MIN_ANCHORS_LONG_SESSION) {
    // Long turns alone are the cheapest thing to fake; memory is not.
    verdict = 'thin';
    reasons.push(
      `${Math.round(credited / 60)} minutes of e-reading with nothing recalled from any page — page turns prove the screen moved, not that anyone read it.`
    );
  }

  if (verdict !== 'reject' && credited < 60) {
    verdict = 'thin';
    reasons.push('Under a minute of credited reading between turns.');
  }

  return {
    verdict,
    creditedSeconds: Math.max(0, Math.round(credited)),
    coverage: Math.round(clamp01(coverage) * 1000) / 1000,
    turns: turns.length,
    claimedPages,
    medianDwellSeconds: medianDwell,
    impossibleTurns,
    repeatedAnchors,
    weakAnchors,
    longestGapSeconds: Math.round(longestGap),
    cadenceCv: cadence.cv,
    metronomic: cadence.metronomic,
    anchorFingerprints: anchorFingerprints(submitted),
    reasons,
  };
}
