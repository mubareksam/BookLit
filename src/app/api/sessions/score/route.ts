import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/server/auth';
import { ensureStoreHydrated, readServerStore } from '@/lib/server/store';
import { estimateUserGenreSpeed } from '@/lib/domain/speedModel';
import { scoreReadingSession } from '@/lib/domain/verificationEngine';
import { computeReaderHonesty, honestyDelta, normalizeTrustScore } from '@/lib/domain/trust';
import { Book, BookGenre, ReadingMedium, ReadingSession, VerificationEvent } from '@/lib/types';
import {
  aggregateWpmFor,
  enqueueReview,
  judgeScan,
  readChallengeReceipt,
  rememberTranscript,
} from '@/lib/server/scanService';
import { writeServerStore } from '@/lib/server/store';
import { evaluateEreaderSeal, type EreaderSeal } from '@/lib/domain/ereaderSeal';
import { readQuestionToken, readVoiceReceipt } from '@/lib/server/scanChallenge';
import { judgeComprehension } from '@/lib/domain/comprehension';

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
  /**
   * What the camera captured at each end: recovered text, page number and the
   * geometry measurements the client made. Images stay on the device.
   */
  startScan?: ScanPayload | null;
  endScan?: ScanPayload | null;
  /** Signed receipt from a passed possession challenge. */
  challengeReceipt?: string | null;
  /** Digital reading only: pages seen, chunk dwell, probe history, aggregate pace. */
  digital?: DigitalPayload | null;
  /**
   * E-book sessions: what the reader did, not what the clock did. Foreground
   * seconds, the pages they turned as they read, and the words they typed from
   * those pages. Judged by `ereaderSeal.ts`, the same rules on every client.
   */
  /**
   * The passage check a client asked for at the start and answered at the end.
   * The token carries the right answer; `chosenIndex` is only the guess.
   */
  comprehension?: { token?: string; chosenIndex?: number } | null;
  /**
   * The receipt `/api/verify-speech` signed when this reader read a passage
   * aloud. The verdict in it is the server's own, from the transcript and the
   * clip it heard — not a summary the client wrote about itself.
   */
  voiceReceipt?: string | null;
  ereader?: {
    wallSeconds?: number;
    foregroundSeconds?: number;
    pageTurns?: { at: number; page: number }[];
    anchors?: { page: number; text: string; at: number }[];
    probes?: { asked: number; passed: number } | null;
  } | null;
}

interface ScanPayload {
  detectedPage?: number;
  observedText?: string;
  ocrConfidence?: number;
  geometry?: Record<string, unknown> | null;
}

interface DigitalPayload {
  visiblePageRatio?: number;
  eligiblePages?: number;
  chunkDwellSatisfied?: boolean;
  comprehensionProbes?: { asked?: number; passed?: number } | null;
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
  // An e-reader that only shows a percentage has no page numbers to move through;
  // its progress is proved by the pages turned in the app, which the seal reads.
  // Paper, and e-readers with pages, still have to move.
  //
  // This includes an e-reader session with *no* turns: it is a real thing a reader
  // can submit — the app open, the book closed — and the seal should say so
  // ("nothing was turned") rather than the route refusing to grade it. A refusal
  // reads as a broken app; a rejected session reads as a verdict.
  const ebookSession = body.medium === 'ebook' && Boolean(body.ereader);
  if (endPage <= startPage && !ebookSession) {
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

  // --- The E-Reader Seal, judged here rather than trusted from the client ----
  const wallSeconds =
    typeof body.monotonicSeconds === 'number' && body.monotonicSeconds > 0
      ? body.monotonicSeconds
      : Math.max(1, Math.round((Date.parse(endedAt.toISOString()) - startedAt.getTime()) / 1000));

  let seal: EreaderSeal | null = null;
  if (body.medium === 'ebook' && body.ereader) {
    seal = evaluateEreaderSeal({
      wallSeconds,
      foregroundSeconds:
        typeof body.ereader.foregroundSeconds === 'number'
          ? body.ereader.foregroundSeconds
          : 0,
      startPage,
      endPage,
      pageTurns: Array.isArray(body.ereader.pageTurns) ? body.ereader.pageTurns : [],
      anchors: Array.isArray(body.ereader.anchors) ? body.ereader.anchors : [],
      probes: body.ereader.probes ?? null,
      // The book's own length, so a claim past the last page cannot be scored
      // as reading.
      pageCount: book.page_count,
    });
  }

  // A reader whose device never moves a page number still turned pages, and the
  // seal counted them. Record them on the row: the CSV export, the analytics
  // chart and the book's own page then read the same number the verdict used,
  // instead of a session that says "p.0 → p.0" and verifies anyway.
  const sealedTurns =
    seal && seal.verdict !== 'reject' && endPage <= startPage ? Math.max(0, seal.turns) : 0;
  const endPageRecorded = endPage > startPage ? endPage : startPage + sealedTurns;

  // --- Scan evidence, judged here rather than trusted from the client --------
  const startJudgement = body.startScan
    ? judgeScan({
        store,
        readerId: viewer.id,
        book,
        body: { bookId: book.id, expectedPage: startPage, ...body.startScan },
      })
    : null;
  const endJudgement = body.endScan
    ? judgeScan({
        store,
        readerId: viewer.id,
        book,
        body: { bookId: book.id, expectedPage: endPage, ...body.endScan },
      })
    : null;

  const challenge = readChallengeReceipt(body.challengeReceipt, viewer.id, book.id);

  let underReview = false;
  for (const judgement of [startJudgement, endJudgement]) {
    if (!judgement) continue;
    // Keep the words: they are what a later possession challenge is checked against.
    rememberTranscript({
      store,
      readerId: viewer.id,
      bookId: book.id,
      page: judgement.observedPage,
      text: judgement.text,
      confidence: judgement.confidence,
    });
    if (judgement.verdict.needsHumanReview) {
      underReview = true;
      enqueueReview({
        store,
        readerId: viewer.id,
        bookId: book.id,
        expectedPage: judgement.expectedPage,
        observedPage: judgement.observedPage,
        verdict: judgement.verdict,
      });
    }
  }

  /**
   * The passage check, verified here and not taken on trust.
   *
   * The token was issued by this server for this reader and this book, and holds
   * the right answer; `chosenIndex` is the guess that came back with it. A forged
   * or foreign token counts as no check at all — never as a pass, and never as a
   * failure either, because a client's mistake is not the reader's dishonesty.
   */
  /**
   * A receipt is only good for the reading it was taken during.
   *
   * Without this, a reader could pass one passage check tonight and attach the same
   * signed token to every session for the next hour — and a voice pass earned once
   * would keep paying. The check has to sit inside the session's own span, with a
   * couple of minutes of slack for a phone that took it just before "start".
   */
  const checkWindowStart = startedAt.getTime() - 120_000;
  const checkWindowEnd = endedAt.getTime() + 60_000;
  const inSessionWindow = (issuedAt: number) =>
    Number.isFinite(issuedAt) &&
    issuedAt >= checkWindowStart &&
    issuedAt <= checkWindowEnd;

  let comprehensionCheck: { result: 'pass' | 'fail' | 'inconclusive'; confidence: number; explanation: string } | null =
    null;
  let comprehensionPage: number | null = null;
  if (body.comprehension) {
    const check = readQuestionToken(String(body.comprehension.token ?? ''));
    if (
      check.ok &&
      check.claim.read === viewer.id &&
      check.claim.book === book.id &&
      check.claim.check &&
      inSessionWindow(check.claim.iat)
    ) {
      const passed = judgeComprehension(
        { correctIndex: check.claim.check.answer },
        body.comprehension.chosenIndex
      );
      comprehensionPage = check.claim.check.page;
      comprehensionCheck = {
        result: passed ? 'pass' : 'fail',
        confidence: passed ? 0.95 : 0.3,
        explanation: passed
          ? 'Answered from a page this reader scanned in the same session.'
          : 'The passage check was missed: the choice was not the word on the page.',
      };
    }
  }

  /**
   * The voice check, read from its receipt.
   *
   * A receipt for another reader, another book, or a forged signature is ignored
   * entirely: no credit, and no penalty either — a client that cannot produce a
   * check has not failed one. A real receipt is scored with the engine's own rules
   * for voice, which is where the analysis lives.
   */
  let voiceCheck: {
    result: 'pass' | 'fail' | 'inconclusive';
    confidence: number;
    matchedRatio: number;
    wps: number;
    whisperMode: boolean;
    rmsVoiceDetected: boolean;
    explanation: string;
  } | null = null;
  if (body.voiceReceipt) {
    const voice = readVoiceReceipt(String(body.voiceReceipt));
    if (
      voice.ok &&
      voice.claim.read === viewer.id &&
      voice.claim.voice &&
      (!voice.claim.book || voice.claim.book === book.id) &&
      inSessionWindow(voice.claim.iat)
    ) {
      const spoken = voice.claim.voice;
      voiceCheck = {
        result: spoken.result,
        confidence: spoken.confidence,
        matchedRatio: spoken.matchedRatio,
        wps: spoken.wps,
        whisperMode: spoken.whisperMode,
        // The recogniser produced words, so there was a voice: four words is the
        // engine's own floor for "someone spoke".
        rmsVoiceDetected: spoken.words >= 4,
        explanation: spoken.explanation,
      };
    }
  }

  const scanProvedPaper = Boolean(
    startJudgement?.verdict.verdict === 'pass' && endJudgement?.verdict.verdict === 'pass'
  );

  const scoring = scoreReadingSession({
    medium: body.medium ?? 'physical',
    book,
    wpmBand,
    startedAtIso: startedAt.toISOString(),
    endedAtIso: endedAt.toISOString(),
    monotonicElapsedSeconds: body.monotonicSeconds,
    startPage,
    endPage,
    hasTier1ScanOrImport: scanProvedPaper,
    liveCameraStart: Boolean(startJudgement),
    liveCameraEnd: Boolean(endJudgement),
    strictChallengeMode: false,
    backgroundSeconds: body.backgroundSeconds,
    focusTransitions: body.focusTransitions,
    voiceCheck,
    comprehensionCheck,
    scanEvidence: {
      start: startJudgement
        ? {
            verdict: startJudgement.verdict.verdict,
            textMatchRatio: startJudgement.verdict.textMatchRatio,
            geometryScore: startJudgement.verdict.geometryScore,
            flatScreenSuspected: startJudgement.verdict.flatScreenSuspected,
          }
        : null,
      end: endJudgement
        ? {
            verdict: endJudgement.verdict.verdict,
            textMatchRatio: endJudgement.verdict.textMatchRatio,
            geometryScore: endJudgement.verdict.geometryScore,
            flatScreenSuspected: endJudgement.verdict.flatScreenSuspected,
          }
        : null,
      challenge,
      underReview,
    },
    digital: body.digital
      ? {
          visiblePageRatio:
            typeof body.digital.visiblePageRatio === 'number' ? body.digital.visiblePageRatio : null,
          eligiblePages:
            typeof body.digital.eligiblePages === 'number' ? body.digital.eligiblePages : null,
          chunkDwellSatisfied:
            typeof body.digital.chunkDwellSatisfied === 'boolean'
              ? body.digital.chunkDwellSatisfied
              : null,
          comprehensionProbes: body.digital.comprehensionProbes
            ? {
                asked: Math.max(0, Math.round(Number(body.digital.comprehensionProbes.asked ?? 0))),
                passed: Math.max(0, Math.round(Number(body.digital.comprehensionProbes.passed ?? 0))),
              }
            : null,
          aggregateWpm: aggregateWpmFor(store, book.id, viewer.id),
        }
      : null,
    ereaderSeal: seal,
    recentVerificationEvents7d: recentEvents7d,
    recentSessions7d,
    sessionId: null,
  });

  if (startJudgement || endJudgement) writeServerStore(store);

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
    end_page: endPageRecorded,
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
    // Fingerprints only: enough to recognise a line reused in a later session,
    // not enough to keep what the reader typed.
    ...(seal && seal.anchorFingerprints.length > 0
      ? { ereader_anchors: seal.anchorFingerprints }
      : {}),
    // Stored with the session, in the database, so the proof survives the tab.
    evidence: {
      scan:
        startJudgement || endJudgement || challenge
          ? {
              start: startJudgement
                ? {
                    verdict: startJudgement.verdict.verdict,
                    textMatchRatio: startJudgement.verdict.textMatchRatio,
                    geometryScore: startJudgement.verdict.geometryScore,
                    flatScreenSuspected: startJudgement.verdict.flatScreenSuspected,
                  }
                : null,
              end: endJudgement
                ? {
                    verdict: endJudgement.verdict.verdict,
                    textMatchRatio: endJudgement.verdict.textMatchRatio,
                    geometryScore: endJudgement.verdict.geometryScore,
                    flatScreenSuspected: endJudgement.verdict.flatScreenSuspected,
                  }
                : null,
              challenge: challenge ?? null,
              underReview,
            }
          : null,
      ereaderSeal: seal,
      digital: body.digital
        ? {
            visiblePageRatio:
              typeof body.digital.visiblePageRatio === 'number' ? body.digital.visiblePageRatio : null,
            eligiblePages:
              typeof body.digital.eligiblePages === 'number' ? body.digital.eligiblePages : null,
            chunkDwellSatisfied:
              typeof body.digital.chunkDwellSatisfied === 'boolean'
                ? body.digital.chunkDwellSatisfied
                : null,
            comprehensionProbes: body.digital.comprehensionProbes
              ? {
                  asked: Number(body.digital.comprehensionProbes.asked ?? 0),
                  passed: Number(body.digital.comprehensionProbes.passed ?? 0),
                }
              : null,
            aggregateWpm: aggregateWpmFor(store, book.id, viewer.id),
          }
        : null,
      // What the passage check decided, and the page it was cut from — the page
      // number is the audit trail, the answer never is.
      comprehension: comprehensionCheck
        ? {
            result: comprehensionCheck.result === 'pass' ? 'pass' : 'fail',
            page: comprehensionPage,
            source: comprehensionPage ? 'scan' : 'unknown',
          }
        : null,
    },
  };

  const finished = book.page_count > 0 && endPageRecorded >= book.page_count;
  const updatedBook: Book = {
    ...book,
    current_page: Math.max(book.current_page, endPageRecorded),
    status: finished ? 'finished' : book.status === 'tbr' ? 'reading' : book.status,
    finished_at: finished ? nowIso : book.finished_at,
    updated_at: nowIso,
  };

  // The feed line for this session is written by /api/sync when the client pushes
  // the saved row — one place, so a session can never be announced twice.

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
      /** For e-book sessions: what the seal credited, and why it did not credit more. */
      seal: seal
        ? {
            verdict: seal.verdict,
            creditedSeconds: seal.creditedSeconds,
            coverage: seal.coverage,
            turns: seal.turns,
            medianDwellSeconds: seal.medianDwellSeconds,
            reasons: seal.reasons,
          }
        : null,
      wordsPerMinute: scoring.wpmObserved,
      expectedMinutes: scoring.predictedMinutes,
      hasLineEvidence,
      /** What would move this from "logged" to "verified". */
      verifiedWouldNeed:
        'A live page scan at both ends, captured while the session runs. The web app does this today; the phone and desktop clients submit typed page lines, which are creditable evidence but not a scan.',
    },
  });
}
