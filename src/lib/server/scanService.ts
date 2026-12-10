import {
  evaluateScanEvidence,
  type PageGeometryMetrics,
  type ScanEvidenceVerdict,
} from '@/lib/domain/scanEvidence';
import {
  issueChallenge,
  issueReceipt,
  pickChallengePage,
  readToken,
} from '@/lib/server/scanChallenge';
import { readServerStore, writeServerStore, type UserCloudBucket } from '@/lib/server/store';
import type { Book, ScanReviewItem, ScanTranscript } from '@/lib/types';

/**
 * The server's side of the scan engine.
 *
 * Everything that decides whether a page is real happens here, once, so the web
 * client, Android and Windows cannot disagree: the clients measure (text, page
 * number, geometry) and this module judges. It also keeps the reader's
 * transcripts — the words recovered from pages they have already read — which is
 * what makes the possession challenge answerable only by someone with the book.
 *
 * Images never arrive here. Text and a handful of numbers do.
 */

/** Pages kept per book, and characters per page: enough to prove a page, small enough to store. */
const PAGES_PER_BOOK = 40;
const CHARS_PER_PAGE = 700;

export interface ScanSubmission extends PageGeometryMetrics {
  page?: PageGeometryMetrics['pagePlanes'];
}

export interface ScanReportBody {
  bookId?: string;
  expectedPage?: number;
  detectedPage?: number;
  observedText?: string;
  ocrConfidence?: number;
  /** Raw client measurements; sanitised by `cleanGeometry` before use. */
  geometry?: PageGeometryMetrics | Record<string, unknown> | null;
  challengeToken?: string;
}

function cleanText(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, 1600) : '';
}

function cleanGeometry(value: unknown): PageGeometryMetrics | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const num = (key: string) => {
    const parsed = Number(raw[key]);
    return Number.isFinite(parsed) ? Math.min(1, Math.max(0, parsed)) : 0;
  };
  const planes = Number(raw.pagePlanes);
  return {
    pagePlanes: Number.isFinite(planes) ? Math.min(2, Math.max(1, Math.round(planes))) : 1,
    spineCurvature: num('spineCurvature'),
    edgeFlatness: num('edgeFlatness'),
    glareRatio: num('glareRatio'),
    textLineSkew: num('textLineSkew'),
    notes: Array.isArray(raw.notes) ? raw.notes.slice(0, 6).map(String) : undefined,
  };
}

function transcriptsFor(
  store: ReturnType<typeof readServerStore>,
  readerId: string,
  bookId: string
): Record<string, ScanTranscript> {
  return store.usersData[readerId]?.scanIndex?.[bookId] ?? {};
}

/**
 * Remember what a page said.
 *
 * Kept per reader and per book, capped so a reader with a thousand pages does not
 * grow the row without bound: the most recent PAGES_PER_BOOK pages survive.
 */
export function rememberTranscript(params: {
  store: ReturnType<typeof readServerStore>;
  readerId: string;
  bookId: string;
  page: number;
  text: string;
  confidence: number;
}): void {
  const text = params.text.slice(0, CHARS_PER_PAGE);
  if (text.length < 40 || params.page <= 0) return;
  const bucket = params.store.usersData[params.readerId];
  if (!bucket) return;

  const index = { ...(bucket.scanIndex ?? {}) };
  const pages = { ...(index[params.bookId] ?? {}) };
  pages[String(params.page)] = {
    page: params.page,
    text,
    confidence: params.confidence,
    captured_at: new Date().toISOString(),
  };

  const ordered = Object.values(pages).sort((a, b) => a.page - b.page);
  const trimmed = ordered.slice(Math.max(0, ordered.length - PAGES_PER_BOOK));
  index[params.bookId] = Object.fromEntries(trimmed.map((entry) => [String(entry.page), entry]));
  bucket.scanIndex = index;
}

export function judgeScan(params: {
  store: ReturnType<typeof readServerStore>;
  readerId: string;
  book: Book;
  body: ScanReportBody;
}): {
  verdict: ScanEvidenceVerdict;
  expectedPage: number;
  observedPage: number;
  text: string;
  confidence: number;
  geometry: PageGeometryMetrics | null;
  challenge: { attempted: boolean; passed: boolean; page?: number; reason?: string } | null;
} {
  const expectedPage = Math.max(0, Math.round(params.body.expectedPage ?? 0));
  const observedPage = Math.max(0, Math.round(params.body.detectedPage ?? 0));
  const text = cleanText(params.body.observedText);
  const geometry = cleanGeometry(params.body.geometry);
  const confidence = Number.isFinite(Number(params.body.ocrConfidence))
    ? Math.min(1, Math.max(0, Number(params.body.ocrConfidence)))
    : 0.6;

  // The expected text is this reader's own earlier transcript of that page. A
  // client cannot supply it, and a screenshot of the current page is not it.
  const known = transcriptsFor(params.store, params.readerId, params.book.id)[String(expectedPage)];
  const expectedText = known?.text ?? null;

  const verdict = evaluateScanEvidence({
    detectedPage: observedPage,
    expectedPage,
    observedText: text,
    expectedText,
    geometry,
    ocrConfidence: confidence,
  });

  let challenge: { attempted: boolean; passed: boolean; page?: number; reason?: string } | null = null;
  if (params.body.challengeToken) {
    const check = readToken(params.body.challengeToken, 'challenge');
    if (!check.ok) {
      challenge = { attempted: true, passed: false, reason: check.reason };
    } else if (check.claim.read !== params.readerId || check.claim.book !== params.book.id) {
      challenge = { attempted: true, passed: false, reason: 'wrong_reader' };
    } else {
      const challengePage = check.claim.page;
      const transcript = transcriptsFor(params.store, params.readerId, params.book.id)[String(challengePage)];
      const challengeVerdict = evaluateScanEvidence({
        detectedPage: observedPage,
        expectedPage: challengePage,
        observedText: text,
        expectedText: transcript?.text ?? null,
        geometry,
        ocrConfidence: confidence,
      });
      challenge = {
        attempted: true,
        passed: challengeVerdict.verdict === 'pass',
        page: challengePage,
        reason: challengeVerdict.reasons[0],
      };
    }
  }

  return { verdict, expectedPage, observedPage, text, confidence, geometry, challenge };
}

/** Queue a partial scan for a human, with the numbers the machine saw. */
export function enqueueReview(params: {
  store: ReturnType<typeof readServerStore>;
  readerId: string;
  bookId: string;
  expectedPage: number;
  observedPage: number;
  verdict: ScanEvidenceVerdict;
}): ScanReviewItem {
  const id = `scanreview-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const item: ScanReviewItem = {
    id,
    user_id: params.readerId,
    book_id: params.bookId,
    expected_page: params.expectedPage,
    detected_page: params.observedPage,
    verdict: 'partial',
    confidence: params.verdict.confidence,
    text_match_ratio: params.verdict.textMatchRatio,
    geometry_score: params.verdict.geometryScore,
    flat_screen_suspected: params.verdict.flatScreenSuspected,
    reasons: params.verdict.reasons.slice(0, 6),
    status: 'pending',
    created_at: new Date().toISOString(),
    resolved_at: null,
    resolution_note: null,
  };
  params.store.scanReviews = { ...(params.store.scanReviews ?? {}), [id]: item };
  // Keep the queue finite: unresolved first, then the newest resolved ones.
  const all = Object.values(params.store.scanReviews);
  if (all.length > 200) {
    const pending = all.filter((entry) => entry.status === 'pending');
    const resolved = all
      .filter((entry) => entry.status !== 'pending')
      .sort((a, b) => (a.resolved_at ?? a.created_at).localeCompare(b.resolved_at ?? b.created_at));
    const kept = [...pending, ...resolved.slice(Math.max(0, resolved.length - (200 - pending.length)))];
    params.store.scanReviews = Object.fromEntries(kept.map((entry) => [entry.id, entry]));
  }
  return item;
}

export function issueChallengeFor(params: {
  store: ReturnType<typeof readServerStore>;
  readerId: string;
  book: Book;
  currentPage: number;
  random?: () => number;
}): { available: boolean; token?: string; page?: number; expiresAt?: string; reason?: string } {
  const transcripts = transcriptsFor(params.store, params.readerId, params.book.id);
  const pages = Object.values(transcripts).map((entry) => entry.page);
  const page = pickChallengePage({
    currentPage: params.currentPage,
    transcribedPages: pages,
    random: params.random,
  });
  if (page === null) {
    return {
      available: false,
      reason:
        'Read a few more pages with the camera first: the challenge asks for a page you have already scanned.',
    };
  }
  const issued = issueChallenge({
    readerId: params.readerId,
    bookId: params.book.id,
    page,
    ttlSeconds: 900,
  });
  return { available: true, token: issued.token, page: issued.page, expiresAt: issued.expiresAt };
}

/**
 * A signed receipt for a passed challenge. The client carries it into session
 * scoring; the server checks the signature there, so it cannot be invented.
 */
export function challengeReceipt(params: {
  readerId: string;
  bookId: string;
  page: number;
  result: 'pass' | 'partial' | 'reject';
}): string {
  return issueReceipt(params);
}

export function readChallengeReceipt(
  token: string | null | undefined,
  readerId: string,
  bookId: string
): { attempted: boolean; passed: boolean; page?: number } | null {
  if (!token) return null;
  const check = readToken(token, 'receipt');
  if (!check.ok) return { attempted: true, passed: false };
  if (check.claim.read !== readerId || check.claim.book !== bookId) {
    return { attempted: true, passed: false };
  }
  return { attempted: true, passed: check.claim.result === 'pass', page: check.claim.page };
}

/** Median reading speed of *other* readers of this book, if there are enough. */
export function aggregateWpmFor(
  store: ReturnType<typeof readServerStore>,
  bookId: string,
  excludeUserId: string
): number | null {
  const speeds: number[] = [];
  for (const [userId, bucket] of Object.entries(store.usersData)) {
    if (userId === excludeUserId) continue;
    const sessions = Object.values(bucket.sessions ?? {}) as Array<{
      book_id?: string;
      verified?: boolean;
      wpm_observed?: number;
    }>;
    for (const session of sessions) {
      if (session?.book_id !== bookId || !session.verified) continue;
      const wpm = Number(session.wpm_observed);
      if (Number.isFinite(wpm) && wpm > 40 && wpm < 1500) speeds.push(wpm);
    }
  }
  if (speeds.length < 3) return null;
  speeds.sort((a, b) => a - b);
  return speeds[Math.floor(speeds.length / 2)];
}

export function bucketFor(
  store: ReturnType<typeof readServerStore>,
  readerId: string
): UserCloudBucket | undefined {
  return store.usersData[readerId];
}

export function persistScanState(): void {
  writeServerStore(readServerStore());
}
