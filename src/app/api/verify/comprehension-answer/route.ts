import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/server/auth';
import { readQuestionToken } from '@/lib/server/scanChallenge';
import { judgeComprehension } from '@/lib/domain/comprehension';

export const dynamic = 'force-dynamic';

/**
 * Answer the passage check.
 *
 * The token issued with the question is the whole state: it says which reader,
 * which book, which page, and where the right answer sits. This route compares a
 * choice with it and answers pass or fail. It is deliberately small — no rows, no
 * bookkeeping — because a check that leaves a trail per answer is a check people
 * learn to game by watching the trail.
 *
 *   POST { token, chosenIndex } → { passed, verdict, explanation, page }
 *
 * Session scoring re-verifies the same token itself, so a session submitted with
 * a forged result cannot gain the +6 a real pass earns.
 */
export async function POST(req: NextRequest) {
  const viewer = getAuthenticatedUser(req);
  if (!viewer) {
    return NextResponse.json({ error: 'Sign in to answer a passage check.' }, { status: 401 });
  }

  let body: { token?: string; chosenIndex?: number; bookId?: string };
  try {
    body = (await req.json()) as { token?: string; chosenIndex?: number; bookId?: string };
  } catch {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 });
  }

  const check = readQuestionToken(String(body.token ?? ''));
  if (!check.ok) {
    return NextResponse.json(
      {
        error:
          check.reason === 'expired'
            ? 'That check expired. Ask for a new one.'
            : 'That check does not belong to this account.',
        reason: check.reason,
      },
      { status: 400 }
    );
  }

  const claim = check.claim;
  if (claim.read !== viewer.id || !claim.check) {
    return NextResponse.json({ error: 'That check is not yours.' }, { status: 403 });
  }
  if (body.bookId && body.bookId !== claim.book) {
    return NextResponse.json({ error: 'That check belongs to another book.' }, { status: 403 });
  }

  const passed = judgeComprehension({ correctIndex: claim.check.answer }, body.chosenIndex);
  return NextResponse.json({
    passed,
    verdict: passed ? 'pass' : 'fail',
    page: claim.check.page,
    explanation: passed
      ? 'Answered from the page you scanned.'
      : 'That choice was not the word on the page. The passage check is worth trying again next session.',
    // The right index is never sent back: a client that gets it once would pass
    // every later check by reading the response instead of the page.
  });
}
