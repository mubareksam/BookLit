import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/server/auth';
import { ensureStoreHydrated, readServerStore, writeServerStore } from '@/lib/server/store';
import {
  aggregateWpmFor,
  enqueueReview,
  judgeScan,
  readChallengeReceipt,
  rememberTranscript,
} from '@/lib/server/scanService';
import type { Book } from '@/lib/types';

export const dynamic = 'force-dynamic';

/**
 * Judge the scans of a session, for clients that score locally.
 *
 * The website writes its own shelf (IndexedDB, offline-first), so it cannot ask
 * the server to create the session. What it can do — and now does — is send the
 * measurements and receive the *verdicts* from the same engine the native apps
 * hit. That is what keeps one set of rules behind three clients:
 *
 *   client: capture, OCR, measure geometry     → numbers
 *   server: compare, judge, queue, sign        → verdicts
 *   client: score with those verdicts, save    → shelf
 */
interface EvidenceBody {
  bookId?: string;
  startPage?: number;
  endPage?: number;
  startScan?: { detectedPage?: number; observedText?: string; ocrConfidence?: number; geometry?: Record<string, unknown> | null } | null;
  endScan?: { detectedPage?: number; observedText?: string; ocrConfidence?: number; geometry?: Record<string, unknown> | null } | null;
  challengeReceipt?: string | null;
}

function summarise(j: ReturnType<typeof judgeScan>) {
  return {
    verdict: j.verdict.verdict,
    confidence: j.verdict.confidence,
    pageMatches: j.verdict.pageMatches,
    textMatchRatio: j.verdict.textMatchRatio,
    geometryScore: j.verdict.geometryScore,
    flatScreenSuspected: j.verdict.flatScreenSuspected,
    needsHumanReview: j.verdict.needsHumanReview,
    reasons: j.verdict.reasons,
  };
}

export async function POST(req: NextRequest) {
  await ensureStoreHydrated();
  const viewer = getAuthenticatedUser(req);
  if (!viewer) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });

  let body: EvidenceBody;
  try {
    body = (await req.json()) as EvidenceBody;
  } catch {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 });
  }

  const store = readServerStore();
  const books = (store.usersData[viewer.id]?.books ?? {}) as Record<string, Book>;
  const book = Object.values(books).find((entry) => entry.id === body.bookId);
  if (!book) return NextResponse.json({ error: 'Book not found.' }, { status: 404 });

  const startPage = Math.max(0, Math.round(Number(body.startPage ?? 0)));
  const endPage = Math.max(0, Math.round(Number(body.endPage ?? 0)));

  const startJudge = body.startScan
    ? judgeScan({ store, readerId: viewer.id, book, body: { bookId: book.id, expectedPage: startPage, ...body.startScan } })
    : null;
  const endJudge = body.endScan
    ? judgeScan({ store, readerId: viewer.id, book, body: { bookId: book.id, expectedPage: endPage, ...body.endScan } })
    : null;

  let underReview = false;
  for (const judge of [startJudge, endJudge]) {
    if (!judge) continue;
    rememberTranscript({
      store,
      readerId: viewer.id,
      bookId: book.id,
      page: judge.observedPage,
      text: judge.text,
      confidence: judge.confidence,
    });
    if (judge.verdict.needsHumanReview) {
      underReview = true;
      enqueueReview({
        store,
        readerId: viewer.id,
        bookId: book.id,
        expectedPage: judge.expectedPage,
        observedPage: judge.observedPage,
        verdict: judge.verdict,
      });
    }
  }

  const challenge = readChallengeReceipt(body.challengeReceipt, viewer.id, book.id);
  if (startJudge || endJudge || challenge) writeServerStore(store);

  return NextResponse.json({
    start: startJudge ? summarise(startJudge) : null,
    end: endJudge ? summarise(endJudge) : null,
    challenge,
    underReview,
    /**
     * What the other readers of this book actually manage, so the client can
     * run the same pace-anomaly rule the native apps run. Null when fewer than
     * three other verified readers exist — no base, no comparison.
     */
    aggregateWpm: aggregateWpmFor(store, book.id, viewer.id),
    /** Both legs judged as paper: the session may be verified. */
    bothLegsPassed:
      Boolean(startJudge && endJudge) &&
      startJudge?.verdict.verdict === 'pass' &&
      endJudge?.verdict.verdict === 'pass',
  });
}
