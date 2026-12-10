import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/server/auth';
import { ensureStoreHydrated, readServerStore, writeServerStore } from '@/lib/server/store';
import { enqueueReview, judgeScan, rememberTranscript } from '@/lib/server/scanService';
import type { Book } from '@/lib/types';

export const dynamic = 'force-dynamic';

/**
 * Judge one page scan.
 *
 * This is the shared entry point for "is this a real page of the book I am
 * reading?" — the web client calls it after a capture, and the native apps call
 * the same route with the same numbers. A verdict of `partial` is queued for a
 * human instead of being silently accepted or silently dropped.
 */
export async function POST(req: NextRequest) {
  await ensureStoreHydrated();
  const viewer = getAuthenticatedUser(req);
  if (!viewer) {
    return NextResponse.json({ error: 'Sign in to verify a page.' }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 });
  }

  const store = readServerStore();
  const bookId = String(body.bookId ?? '');
  const books = (store.usersData[viewer.id]?.books ?? {}) as Record<string, Book>;
  const book = Object.values(books).find((entry) => entry.id === bookId);
  if (!book) return NextResponse.json({ error: 'Book not found.' }, { status: 404 });

  const judged = judgeScan({
    store,
    readerId: viewer.id,
    book,
    body: {
      bookId,
      expectedPage: Number(body.expectedPage ?? 0),
      detectedPage: Number(body.detectedPage ?? 0),
      observedText: String(body.observedText ?? ''),
      ocrConfidence: Number(body.ocrConfidence ?? 0.6),
      geometry: (body.geometry ?? null) as never,
    },
  });

  // Every legible scan becomes part of this reader's transcript for that book —
  // it is what a later possession challenge is checked against.
  rememberTranscript({
    store,
    readerId: viewer.id,
    bookId,
    page: judged.observedPage,
    text: judged.text,
    confidence: judged.confidence,
  });

  let reviewId: string | null = null;
  if (judged.verdict.needsHumanReview) {
    reviewId = enqueueReview({
      store,
      readerId: viewer.id,
      bookId,
      expectedPage: judged.expectedPage,
      observedPage: judged.observedPage,
      verdict: judged.verdict,
    }).id;
  }

  writeServerStore(store);

  return NextResponse.json({
    verdict: judged.verdict.verdict,
    confidence: judged.verdict.confidence,
    pageMatches: judged.verdict.pageMatches,
    textMatchRatio: judged.verdict.textMatchRatio,
    geometryScore: judged.verdict.geometryScore,
    flatScreenSuspected: judged.verdict.flatScreenSuspected,
    needsHumanReview: judged.verdict.needsHumanReview,
    reasons: judged.verdict.reasons,
    reviewId,
  });
}
