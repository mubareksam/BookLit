import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/server/auth';
import { ensureStoreHydrated, readServerStore } from '@/lib/server/store';
import { estimateUserGenreSpeed } from '@/lib/domain/speedModel';
import { scoreReadingSession } from '@/lib/domain/verificationEngine';
import { computeReaderHonesty, honestyDelta, normalizeTrustScore } from '@/lib/domain/trust';
import { Book, BookGenre, ReadingMedium, ReadingSession, VerificationEvent } from '@/lib/types';

export const dynamic = 'force-dynamic';

/**
 * Score a session on the server, so every client lands on the same number.
 *
 * The native apps cannot run the TypeScript verification engine, and they used
 * to invent a session of their own: `verified: false, trust 740`, every time.
 * That is not honest — it is a placeholder wearing a badge. Now a native session
 * is submitted as evidence (pages, a monotonic timer, the lines the reader typed
 * at each end) and the *same* rules the website uses decide the tier, the
 * Honest Rate and whether anything was flagged. The client then pushes the
 * returned payload through `/api/sync`, as it always did.
 *
 * What this endpoint will not do is pretend a typed line is a camera scan. A
 * session without live page capture can be clean and credited, but it stays
 * unverified (`tier: none`) and can never settle a duel.
 */

interface ScoreBody {
  bookId?: string;
  medium?: ReadingMedium;
  startPage?: number;
  endPage?: number;
  startedAt?: string;
  endedAt?: string;
  /** Seconds from a monotonic clock; detects a device clock being moved. */
  monotonicSeconds?: number;
  /** Evidence: what the reader typed at the start and end of the session. */
  startLine?: string;
  endLine?: string;
  focusTransitions?: number;
  backgroundSeconds?: number;
  notes?: string;
}

function cleanLine(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, 280) : '';
}

export async function POST(req: NextRequest) {
  await ensureStoreHydrated();

  const viewer = getAuthenticatedUser(req);
  if (!viewer) {
    return NextResponse.json(
      { error: 'Sign in to log a session.', code: 'NO_SESSION' },
      { status: 401 }
    );
  }

  let body: ScoreBody;
  try {
    body = (await req.json()) as ScoreBody;
  } catch {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 });
  }

  const startPage = Math.max(0, Math.round(body.startPage ?? 0));
  const endPage = Math.max(0, Math.round(body.endPage ?? 0));
  if (endPage <= startPage) {
    return NextResponse.json(
      {
        error: 'An end page past the start page is what proves you moved.',
        code: 'NO_PROGRESS',
      },
      { status: 400 }
    );
  }

  const store = readServerStore();
  const bucket = store.usersData[viewer.id];
  const books = Object.values((bucket?.books ?? {}) as Record<string, Book>);
  const book = books.find((b) => b.id === body.bookId);
  if (!book) {
    return NextResponse.json({ error: 'Book not found on your shelf.' }, { status: 404 });
  }

  const sessions = Object.values((bucket?.sessions ?? {}) as Record<string, ReadingSession>).map(
    (s) => ({ ...s, trust_score: normalizeTrustScore(s.trust_score, s.trust_scale), trust_scale: 1000 })
  );
  const verificationEvents = Object.values(
    (bucket?.verificationEvents ?? {}) as Record<string, VerificationEvent>
  );
  const booksById = new Map(books.map((b) => [b.id, b]));

  const startedAt = body.startedAt ? new Date(body.startedAt) : new Date();
  const endedAt = body.endedAt ? new Date(body.endedAt) : new Date();
  const wallMinutes = (endedAt.getTime() - startedAt.getTime()) / 60_000;
  if (!Number.isFinite(wallMinutes) || wallMinutes <= 0 || wallMinutes > 12 * 60) {
    return NextResponse.json(
      { error: 'That session length does not look real. Try again.', code: 'BAD_WINDOW' },
      { status: 400 }
    );
  }

  const genre = (book.genre?.[0] ?? 'general_nonfiction') as BookGenre;
  const verifiedSessions = sessions.filter((s) => s.verified && !s.strike_issued);
  const wpmBand = estimateUserGenreSpeed(genre, verifiedSessions, booksById, book.difficulty_band);

  const sevenDaysAgo = endedAt.getTime() - 7 * 86_400_000;
  const recentEvents7d = verificationEvents.filter(
    (ev) => new Date(ev.created_at).getTime() >= sevenDaysAgo
  );
  const recentSessions7d = sessions.filter(
    (s) => new Date(s.ended_at).getTime() >= sevenDaysAgo
  );

  const startLine = cleanLine(body.startLine);
  const endLine = cleanLine(body.endLine);
  const hasLineEvidence = startLine.length >= 12 && endLine.length >= 12 && startLine !== endLine;

  const scoring = scoreReadingSession({
    medium: body.medium ?? 'physical',
    book,
    wpmBand,
    startedAtIso: startedAt.toISOString(),
    endedAtIso: endedAt.toISOString(),
    monotonicElapsedSeconds: body.monotonicSeconds,
    startPage,
    endPage,
    hasTier1ScanOrImport: false,
    liveCameraStart: false,
    liveCameraEnd: false,
    strictChallengeMode: false,
    backgroundSeconds: body.backgroundSeconds,
    focusTransitions: body.focusTransitions,
    voiceCheck: null,
    comprehensionCheck: null,
    recentVerificationEvents7d: recentEvents7d,
    recentSessions7d,
  });

  const sessionId = `sess-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const nowIso = new Date().toISOString();

  // Typed page evidence is recorded as an event, not as a scan: it is what the
  // reader saw, and it can be read back in the session history.
  const events: VerificationEvent[] = hasLineEvidence
    ? [
        {
          id: `ve-${Date.now().toString(36)}-s`,
          user_id: viewer.id,
          session_id: sessionId,
          type: 'scan_start',
          result: 'inconclusive',
          confidence: 0.4,
          metadata_json: { source: 'typed_line', page: startPage, text: startLine },
          created_at: startedAt.toISOString(),
        },
        {
          id: `ve-${Date.now().toString(36)}-e`,
          user_id: viewer.id,
          session_id: sessionId,
          type: 'scan_end',
          result: 'inconclusive',
          confidence: 0.4,
          metadata_json: { source: 'typed_line', page: endPage, text: endLine },
          created_at: endedAt.toISOString(),
        },
      ]
    : [];

  const session: ReadingSession = {
    id: sessionId,
    user_id: viewer.id,
    book_id: book.id,
    medium: body.medium ?? 'physical',
    started_at: startedAt.toISOString(),
    ended_at: endedAt.toISOString(),
    start_page: startPage,
    end_page: endPage,
    verified: scoring.verified,
    live_camera_verified: false,
    challenge_eligible: scoring.challengeEligible,
    challenge_id: null,
    verification_tier: scoring.verificationTier,
    trust_score: scoring.trustScore,
    trust_scale: scoring.trustScale,
    predicted_minutes: scoring.predictedMinutes,
    actual_minutes: scoring.actualMinutes,
    wpm_observed: scoring.wpmObserved,
    wpm_expected_range_low: wpmBand.lowWpm,
    wpm_expected_range_high: wpmBand.highWpm,
    flags_json: scoring.flags,
    strike_issued: scoring.strikeIssued,
    cure_session_id: null,
    is_cure_for_session_id: null,
    synced: true,
    notes: (body.notes ?? '').slice(0, 400),
  };

  const finished = book.page_count > 0 && endPage >= book.page_count;
  const updatedBook: Book = {
    ...book,
    current_page: Math.max(book.current_page, endPage),
    status: finished ? 'finished' : book.status === 'tbr' ? 'reading' : book.status,
    finished_at: finished ? nowIso : book.finished_at,
    updated_at: nowIso,
  };

  const before = computeReaderHonesty({ sessions, strikeCount: viewer.strike_count ?? 0 });
  const after = computeReaderHonesty({
    sessions: [...sessions, session],
    strikeCount: (viewer.strike_count ?? 0) + (scoring.strikeIssued ? 1 : 0),
  });

  return NextResponse.json({
    session,
    book: updatedBook,
    verificationEvents: events,
    verdict: {
      verified: scoring.verified,
      tier: scoring.verificationTier,
      trustScore: scoring.trustScore,
      trustPercent: Math.round((scoring.trustScore / 10) * 10) / 10,
      message: scoring.summaryMessage,
      flags: scoring.flags,
      strikeIssued: scoring.strikeIssued,
      creditMultiplier: scoring.creditMultiplier,
      challengeEligible: scoring.challengeEligible,
      /** Honest Rate before and after this session, on the 0–1000 scale. */
      honestyBefore: before.score,
      honestyAfter: after.score,
      honestyDelta: honestyDelta(before, after),
      minutesLogged: scoring.actualMinutes,
      wordsPerMinute: scoring.wpmObserved,
      expectedMinutes: scoring.predictedMinutes,
      hasLineEvidence,
      /** What would move this from "logged" to "verified". */
      verifiedWouldNeed:
        'A live page scan at both ends, captured while the session runs. The web app does this today; the phone and desktop clients submit typed page lines, which are creditable evidence but not a scan.',
    },
  });
}
