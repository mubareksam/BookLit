import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/server/auth';
import { ensureStoreHydrated, readServerStore } from '@/lib/server/store';
import { issueQuestionToken } from '@/lib/server/scanChallenge';
import { buildComprehensionQuestion } from '@/lib/domain/comprehension';
import type { Book } from '@/lib/types';

export const dynamic = 'force-dynamic';

/**
 * Ask the reader something about a page they have already read.
 *
 * The question is cut from a transcript the *server* holds — text recovered when
 * they photographed that page — so it is about words that were really in front of
 * them, not a passage the client chose to quote. When there is no transcript yet
 * the book's own sample passage is used, and when neither exists this answers 409:
 * a session is never failed for a check that could not be set.
 *
 * The answer travels back inside the signed token only. The response carries the
 * prompt, the choices and a token — nothing that reveals which one is right.
 *
 *   POST { bookId, page? } → { token, prompt, options, page, expiresAt }
 */
export async function POST(req: NextRequest) {
  await ensureStoreHydrated();
  const viewer = getAuthenticatedUser(req);
  if (!viewer) {
    return NextResponse.json({ error: 'Sign in for a passage check.' }, { status: 401 });
  }

  let body: { bookId?: string; page?: number | null };
  try {
    body = (await req.json()) as { bookId?: string; page?: number | null };
  } catch {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 });
  }

  const store = readServerStore();
  const bucket = store.usersData[viewer.id];
  const books = (bucket?.books ?? {}) as Record<string, Book>;
  const book = Object.values(books).find((entry) => entry.id === String(body.bookId ?? ''));
  if (!book) return NextResponse.json({ error: 'Book not found.' }, { status: 404 });

  const behind = typeof body.page === 'number' && body.page > 0 ? body.page : book.current_page ?? 0;
  const transcripts = Object.values(bucket?.scanIndex?.[book.id] ?? {})
    .filter((page) => page.text.trim().length >= 120)
    .filter((page) => behind <= 0 || page.page < behind)
    .sort((a, b) => b.page - a.page);

  for (const page of transcripts.slice(0, 8)) {
    const question = buildComprehensionQuestion(page.text, { page: page.page });
    if (!question) continue;
    const token = issueQuestionToken({
      readerId: viewer.id,
      bookId: book.id,
      page: page.page,
      prompt: question.prompt,
      answer: question.correctIndex,
      options: question.options.length,
    });
    return NextResponse.json({
      token,
      prompt: question.prompt,
      options: question.options,
      page: question.page,
      source: 'your scan of this page',
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    });
  }

  const sample = (book.sample_passages ?? []).find((passage) => passage.question);
  if (sample?.question) {
    const token = issueQuestionToken({
      readerId: viewer.id,
      bookId: book.id,
      page: sample.pageStart,
      prompt: sample.question.prompt,
      answer: sample.question.correctIndex,
      options: sample.question.options.length,
    });
    return NextResponse.json({
      token,
      prompt: sample.question.prompt,
      options: sample.question.options,
      page: sample.pageStart,
      source: 'the sample passage for this book',
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    });
  }

  return NextResponse.json(
    {
      error: 'No page of this book has been scanned yet, so there is nothing to ask about.',
      reason: 'no_reference',
    },
    { status: 409 }
  );
}
