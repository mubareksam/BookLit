import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/server/auth';
import { ensureStoreHydrated, readServerStore, writeServerStore } from '@/lib/server/store';
import {
  challengeReceipt,
  issueChallengeFor,
  judgeScan,
  rememberTranscript,
} from '@/lib/server/scanService';
import type { Book } from '@/lib/types';

export const dynamic = 'force-dynamic';

/**
 * The possession challenge.
 *
 *   GET  ?bookId=…  → a signed challenge naming an *earlier* page of this book
 *                     that the reader has already photographed.
 *   POST            → the answer: what the camera saw when asked for that page.
 *
 * Both halves are here rather than in the client, so every platform asks the same
 * question and accepts the same proof. A passed answer comes back as a signed
 * receipt that session scoring verifies; a client cannot mint one.
 */

function findBook(bookId: string, readerId: string): Book | null {
  const store = readServerStore();
  const books = (store.usersData[readerId]?.books ?? {}) as Record<string, Book>;
  return Object.values(books).find((book) => book.id === bookId) ?? null;
}

export async function GET(req: NextRequest) {
  await ensureStoreHydrated();
  const viewer = getAuthenticatedUser(req);
  if (!viewer) {
    return NextResponse.json({ error: 'Sign in to take a scan challenge.' }, { status: 401 });
  }

  const bookId = req.nextUrl.searchParams.get('bookId') ?? '';
  const book = findBook(bookId, viewer.id);
  if (!book) return NextResponse.json({ error: 'Book not found.' }, { status: 404 });

  const store = readServerStore();
  const issued = issueChallengeFor({
    store,
    readerId: viewer.id,
    book,
    currentPage: Math.max(1, book.current_page ?? 1),
  });

  return NextResponse.json({
    ...issued,
    rule:
      'Booklit asks for a page you read earlier, from the same copy of the book. Hold the book; the current page will not answer this.',
  });
}

interface ChallengeAnswer {
  token?: string;
  bookId?: string;
  expectedPage?: number;
  detectedPage?: number;
  observedText?: string;
  ocrConfidence?: number;
  geometry?: Record<string, unknown> | null;
}

export async function POST(req: NextRequest) {
  await ensureStoreHydrated();
  const viewer = getAuthenticatedUser(req);
  if (!viewer) {
    return NextResponse.json({ error: 'Sign in to answer a scan challenge.' }, { status: 401 });
  }

  let body: ChallengeAnswer;
  try {
    body = (await req.json()) as ChallengeAnswer;
  } catch {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 });
  }

  const book = findBook(String(body.bookId ?? ''), viewer.id);
  if (!book) return NextResponse.json({ error: 'Book not found.' }, { status: 404 });

  const store = readServerStore();
  const judged = judgeScan({
    store,
    readerId: viewer.id,
    book,
    body: {
      bookId: book.id,
      expectedPage: Number(body.expectedPage ?? 0),
      detectedPage: Number(body.detectedPage ?? 0),
      observedText: String(body.observedText ?? ''),
      ocrConfidence: Number(body.ocrConfidence ?? 0.6),
      geometry: body.geometry as never,
      challengeToken: String(body.token ?? ''),
    },
  });

  const challenge = judged.challenge;
  const receipt =
    challenge?.passed && typeof challenge.page === 'number'
      ? challengeReceipt({
          readerId: viewer.id,
          bookId: book.id,
          page: challenge.page,
          result: 'pass',
        })
      : null;

  // A correct answer refreshes the transcript for that page, so the reader's own
  // verified reading becomes the reference for the next challenge.
  if (judged.verdict.verdict === 'pass' && typeof challenge?.page === 'number') {
    rememberTranscript({
      store,
      readerId: viewer.id,
      bookId: book.id,
      page: challenge.page,
      text: judged.text,
      confidence: judged.confidence,
    });
    writeServerStore(store);
  }

  return NextResponse.json({
    passed: Boolean(challenge?.passed),
    receipt,
    verdict: judged.verdict.verdict,
    confidence: judged.verdict.confidence,
    reasons: judged.verdict.reasons,
    page: challenge?.page ?? null,
  });
}
