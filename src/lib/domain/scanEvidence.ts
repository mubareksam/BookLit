/**
 * Scan evidence: what a photograph of a page can actually prove.
 *
 * A camera aimed at paper gives three independent kinds of evidence, and Booklit
 * uses all three because each one alone is easy to fake:
 *
 *   1. **Text** — the characters recovered from the page. A screenshot of the
 *      right page passes this, so it is never enough on its own.
 *   2. **Geometry** — an open book has two planes meeting at a curved gutter,
 *      with the outer edges flatter and less bright. A flat monitor is a single
 *      plane with uniformly sharp edges. This is what a screenshot fails.
 *   3. **Possession over time** — a challenge for a *different, earlier* page,
 *      compared against the transcript Booklit already captured from that same
 *      reader. Someone holding only the page they are reading cannot answer it.
 *
 * The rules here are pure functions with no I/O, so they run identically behind
 * the web client, the Android app and the Windows app, and they can be tested
 * without a camera. The client's only job is to measure; the verdict is shared.
 */

export interface PageGeometryMetrics {
  /** How many distinct page planes were found: 1 (single/flat) or 2 (open spread). */
  pagePlanes: number;
  /** 0–1: how strongly the gutter curves away near the spine. Paper ≫ screen. */
  spineCurvature: number;
  /** 0–1: how flat and evenly lit the outer thirds are. Screens read high. */
  edgeFlatness: number;
  /** 0–1: fraction of the frame lost to specular glare. */
  glareRatio: number;
  /** 0–1: how uneven the text baselines are across the page (perspective). */
  textLineSkew: number;
  /** Optional: what the client says it measured, for auditing. */
  notes?: string[];
}

export interface ScanEvidenceInput {
  detectedPage: number;
  expectedPage: number;
  /** Text recovered on-device. Never uploaded as an image. */
  observedText: string;
  /** Text Booklit already has for that page (from this reader's own transcript). */
  expectedText?: string | null;
  geometry?: PageGeometryMetrics | null;
  /** 0–1 from the OCR engine; low confidence is not a failure, just less proof. */
  ocrConfidence?: number;
}

export interface ScanEvidenceVerdict {
  /** `pass` = all available checks agree; `partial` = worth a human look. */
  verdict: 'pass' | 'partial' | 'reject';
  confidence: number;
  pageMatches: boolean;
  textMatchRatio: number | null;
  geometryScore: number | null;
  flatScreenSuspected: boolean;
  needsHumanReview: boolean;
  reasons: string[];
}

export const TEXT_MATCH_PASS = 0.22;
export const TEXT_MATCH_REJECT = 0.08;
export const GEOMETRY_PASS = 0.52;
export const GEOMETRY_FLAT = 0.18;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/** Levenshtein distance, capped: we only care about 0, 1 or "more". */
function withinOneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  const lengthDelta = Math.abs(a.length - b.length);
  if (lengthDelta > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
      continue;
    }
    edits += 1;
    if (edits > 1) return false;
    if (a.length > b.length) i += 1;
    else if (a.length < b.length) j += 1;
    else {
      i += 1;
      j += 1;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9\u1200-\u137f\s]/g, ' ')
    .split(/\s+/)
    // Function words carry no proof: "the" and "and" appear on every page of
    // every book. Only words long enough to be a choice are compared.
    .filter((token) => token.length > 3);
}

/**
 * How much of the expected page the observation recovered.
 *
 * Deliberately a *recall* score with a tolerance of one character per word:
 * phone cameras miss letters, misread `rn` as `m`, and drop accents. A perfect
 * score is therefore suspicious proof of a copy, not a great one — geometry and
 * the possession challenge are what separate a photograph of paper from a
 * screenshot of a page.
 */
export function textMatchRatio(observedText: string, expectedText: string): number | null {
  const expected = tokenize(expectedText);
  const observed = tokenize(observedText);
  // Fewer than ~8 substantive words cannot separate two pages of prose.
  if (expected.length < 8 || observed.length < 8) return null;

  const observedSet = new Set(observed);
  const observedShort = observed.filter((token) => token.length >= 5);
  let matched = 0;

  for (const token of expected) {
    if (observedSet.has(token)) {
      matched += 1;
      continue;
    }
    if (token.length >= 5) {
      const near = observedShort.some((candidate) => withinOneEdit(candidate, token));
      if (near) matched += 1;
    }
  }

  return clamp01(matched / expected.length);
}

/** The geometry score: paper, or a picture of paper? */
export function geometryScore(metrics: PageGeometryMetrics | null | undefined): number | null {
  if (!metrics) return null;
  const planes = metrics.pagePlanes >= 2 ? 1 : 0;
  // Weighted on purpose: the gutter curve and the fanning text baselines are what
  // a flat screen cannot produce. Even lighting at the edges is only a weak hint.
  const spread = clamp01(metrics.spineCurvature) * 0.5;
  const skew = clamp01(metrics.textLineSkew) * 0.3;
  const edges = clamp01(metrics.edgeFlatness) * 0.15;
  const glarePenalty = clamp01(metrics.glareRatio) * 0.25;
  return clamp01(spread + skew + edges + planes * 0.05 - glarePenalty);
}

/**
 * A flat screen: one plane, no gutter curve, and edges that stay sharp to the
 * millimetre. This is the signature a phone photograph of a monitor leaves.
 */
export function looksLikeFlatScreen(metrics: PageGeometryMetrics | null | undefined): boolean {
  if (!metrics) return false;
  const noGutter = clamp01(metrics.spineCurvature) < 0.08;
  const noPerspective = clamp01(metrics.textLineSkew) < 0.06;
  return metrics.pagePlanes < 2 && noGutter && noPerspective;
}

export function evaluateScanEvidence(input: ScanEvidenceInput): ScanEvidenceVerdict {
  const reasons: string[] = [];
  const pageMatches = Math.abs(input.detectedPage - input.expectedPage) <= 1;
  if (!pageMatches) {
    reasons.push(
      `The page shown is ${input.detectedPage || 'unreadable'}, not ${input.expectedPage}.`
    );
  }

  const textRatio =
    input.expectedText && input.expectedText.trim().length > 40
      ? textMatchRatio(input.observedText, input.expectedText)
      : null;
  if (textRatio !== null) {
    if (textRatio >= TEXT_MATCH_PASS) reasons.push('The words on the page match what Booklit expects.');
    else if (textRatio <= TEXT_MATCH_REJECT) reasons.push('The words on the page do not match this page of the book.');
    else reasons.push('Only part of the page was legible — this needs a second look.');
  }

  const geometry = geometryScore(input.geometry);
  const flatScreen = looksLikeFlatScreen(input.geometry);
  if (flatScreen) reasons.push('The page reads as a flat screen: no gutter curve, edges perfectly sharp.');
  else if (geometry !== null && geometry >= GEOMETRY_PASS) reasons.push('The page curves like paper in an open book.');
  else if (geometry !== null && geometry < GEOMETRY_FLAT) reasons.push('The page geometry is flat or unreadable.');

  const ocr = clamp01(input.ocrConfidence ?? 0.6);
  if (ocr < 0.25) reasons.push('The text was barely legible.');

  let verdict: ScanEvidenceVerdict['verdict'];
  if (flatScreen) verdict = 'reject';
  else if (!pageMatches && (textRatio === null || textRatio <= TEXT_MATCH_REJECT)) verdict = 'reject';
  else if (!pageMatches) verdict = 'partial';
  else if (textRatio !== null && textRatio <= TEXT_MATCH_REJECT) verdict = 'reject';
  else if (ocr < 0.25) verdict = 'partial';
  else if (geometry === null) {
    // No geometry analysis (a client that cannot measure it, or a very odd
    // photo): never silently upgrade, never falsely reject on text alone. The
    // session stays creditable and waits for a human.
    verdict = 'partial';
  } else if (geometry >= GEOMETRY_PASS && (textRatio === null || textRatio >= TEXT_MATCH_PASS)) {
    verdict = 'pass';
  } else if (geometry >= GEOMETRY_PASS) verdict = 'partial';
  else verdict = 'reject';

  const confidenceParts: number[] = [pageMatches ? 0.35 : 0];
  if (textRatio !== null) confidenceParts.push(textRatio * 0.3);
  if (geometry !== null) confidenceParts.push(geometry * 0.25);
  confidenceParts.push(ocr * 0.1);
  const confidence = clamp01(confidenceParts.reduce((sum, part) => sum + part, 0));

  return {
    verdict,
    confidence: Math.round(confidence * 100) / 100,
    pageMatches,
    textMatchRatio: textRatio === null ? null : Math.round(textRatio * 100) / 100,
    geometryScore: geometry === null ? null : Math.round(geometry * 100) / 100,
    flatScreenSuspected: flatScreen,
    needsHumanReview: verdict === 'partial',
    reasons,
  };
}
