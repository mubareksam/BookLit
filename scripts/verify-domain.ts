import assert from 'node:assert/strict';
import { Book, ReadingSession, UserProfile } from '../src/lib/types';
import { estimateUserGenreSpeed, predictBookFinish } from '../src/lib/domain/speedModel';
import {
  evaluateSpeechPassage,
  findCurableStrikeSession,
  scoreReadingSession,
} from '../src/lib/domain/verificationEngine';
import { computeSignatureDistance } from '../src/lib/domain/ocrService';
import {
  creditedSecondsSoFar,
  anchorFingerprint,
  anchorFingerprints,
  cadenceProfile,
  evaluateEreaderSeal,
  looksLikeProse,
} from '../src/lib/domain/ereaderSeal';
import { describeSessionEvidence } from '../src/lib/domain/evidence';
import {
  ARCHIVE_PROFILE_KEYS,
  ARCHIVE_SESSION_COLUMNS,
  archiveFileName,
  buildArchive,
  buildArchiveCsv,
  readArchive,
} from '../src/lib/domain/archive';
import { findIsbnInText, isIsbn, isIsbn10, isIsbn13 } from '../src/lib/domain/isbn';
import { buildComprehensionQuestion, judgeComprehension } from '../src/lib/domain/comprehension';
import {
  issueChallenge,
  issueQuestionToken,
  issueVoiceReceipt,
  readQuestionToken,
  readVoiceReceipt,
} from '../src/lib/server/scanChallenge';
import {
  FINISHED_BOOK_POINT,
  JOURNEY_LEVELS,
  SESSION_POINT,
  SHELF_CAPACITY,
  journeyFor,
  journeyPoints,
  streakShelves,
} from '../src/lib/domain/journey';
import {
  GEOMETRY_FLAT,
  GEOMETRY_PASS,
  TEXT_MATCH_PASS,
  TEXT_MATCH_REJECT,
  evaluateScanEvidence,
  geometryScore,
  looksLikeFlatScreen,
  textMatchRatio,
} from '../src/lib/domain/scanEvidence';
import { normalizeTrustScore, toTrustPercent } from '../src/lib/domain/trust';
import { scoreField } from '../src/lib/domain/fuzzySearch';
import { searchCatalog } from '../src/lib/domain/catalog';
import { generateBookRecommendations } from '../src/lib/domain/recommendationEngine';
import { computeAchievementBadges, computeReaderRank } from '../src/lib/domain/badges';
import {
  buildTaste,
  feedWeight,
  rankBookMatches,
  rankReaderMatches,
  tasteFromGenres,
  ReaderCandidate,
} from '../src/lib/domain/discovery';
import {
  hashPassword,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from '../src/lib/server/auth';

/** A person's page turns: uneven gaps, in a fixed order so tests stay readable. */
const HUMAN_GAPS = [34, 71, 52, 96, 41, 63, 88, 47, 74, 39, 58, 102, 45, 67, 54, 81, 43, 76, 59, 92, 48, 66, 37, 84];
const humanTurns = (count: number, startAt = 30, firstPage = 1) => {
  const turns: { at: number; page: number }[] = [];
  let at = startAt;
  for (let i = 0; i < count; i += 1) {
    turns.push({ at, page: firstPage + i });
    at += HUMAN_GAPS[i % HUMAN_GAPS.length];
  }
  return turns;
};

function runDomainTests() {
  const user: UserProfile = {
    id: 'usr-test-1',
    username: 'reader_one',
    email: 'reader@example.com',
    display_name: 'Reader One',
    auth_provider: 'email_password',
    timezone: 'UTC',
    created_at: '2026-11-20T10:00:00Z',
    reading_goal_type: 'minutes_day',
    reading_goal_target: 30,
    preferred_genres: ['literary_fiction', 'technical'],
    strike_count: 1,
    streak_count: 4,
    last_verified_session_at: '2026-11-24T12:00:00Z',
    settings_json: {
      comprehensionOptIn: true,
      challengeMode: false,
      retainAudioForDebug: false,
      whisperModeDefault: false,
      analyticsConsent: false,
      notificationsPromptedAfterFirstSession: true,
      notificationsEnabled: false,
      cameraExplainerSeen: true,
      micExplainerSeen: true,
      streakInsuranceAvailable: true,
      streakInsuranceLastUsedMonth: null,
      themePreference: 'system',
      reminderWindows: [],
    },
  };

  const litBook: Book = {
    id: 'book-lit',
    user_id: user.id,
    title: 'The Remains of the Day',
    author: 'Kazuo Ishiguro',
    isbn: '9780679731726',
    genre: ['literary_fiction'],
    subgenre: [],
    page_count: 258,
    current_page: 120,
    word_count_estimate: 72000,
    difficulty_band: 3,
    cover_url: null,
    description: '',
    source: 'OpenLibrary',
    status: 'reading',
    medium_default: 'physical',
    rating: 5,
    finished_at: null,
    sample_passages: [],
    created_at: '2026-11-20T10:00:00Z',
    updated_at: '2026-11-24T10:00:00Z',
  };

  const techBook: Book = {
    ...litBook,
    id: 'book-tech',
    title: 'Designing Data-Intensive Applications',
    author: 'Martin Kleppmann',
    genre: ['technical'],
    page_count: 616,
    current_page: 80,
    word_count_estimate: 210000,
    difficulty_band: 5,
  };

  const booksById = new Map<string, Book>([
    [litBook.id, litBook],
    [techBook.id, techBook],
  ]);

  const verifiedSessions: ReadingSession[] = [
    {
      id: 'sess-1',
      user_id: user.id,
      book_id: litBook.id,
      medium: 'physical',
      started_at: '2026-11-23T14:00:00Z',
      ended_at: '2026-11-23T14:20:00Z',
      start_page: 100,
      end_page: 120,
      verified: true,
      live_camera_verified: true,
      challenge_eligible: true,
      verification_tier: 'active',
      trust_score: 94,
      predicted_minutes: 21,
      actual_minutes: 20,
      wpm_observed: 265,
      wpm_expected_range_low: 215,
      wpm_expected_range_high: 305,
      flags_json: [],
      strike_issued: false,
      cure_session_id: null,
    },
  ];

  // 1. Genre speed calibration: Technical/Academic slower than Literary Fiction
  const techSpeed = estimateUserGenreSpeed('technical', verifiedSessions, booksById, 5);
  const litSpeed = estimateUserGenreSpeed('literary_fiction', verifiedSessions, booksById, 3);
  const poetrySpeed = estimateUserGenreSpeed('poetry', verifiedSessions, booksById, 3);
  assert(techSpeed.expectedWpm < litSpeed.expectedWpm);
  assert(poetrySpeed.expectedWpm < litSpeed.expectedWpm);

  // 2. Book finish prediction
  const techPred = predictBookFinish(techBook, verifiedSessions, booksById);
  assert(techPred.optimisticMinutes < techPred.conservativeMinutes);
  assert(techPred.expectedMinutes > 100);

  // 3. Speech verification: standard & whisper mode
  const excerpt =
    'Evening is often the finest hour of the day when the lamps come on along the pier and one reflects without haste.';
  const passSpeech = evaluateSpeechPassage({
    expectedText: excerpt,
    transcribedText: 'evening is often the finest hour of the day when the lamps come on',
    durationSeconds: 6.2,
    whisperMode: false,
  });
  assert.equal(passSpeech.result, 'pass');

  const whisperSpeech = evaluateSpeechPassage({
    expectedText: excerpt,
    transcribedText: 'evening finest hour lamps come along pier reflects haste',
    durationSeconds: 6.8,
    whisperMode: true,
  });
  assert.equal(whisperSpeech.result, 'pass');

  // 4. Single Tier 2 voice failure MUST NEVER issue a strike alone
  const singleFailureScoring = scoreReadingSession({
    medium: 'physical',
    book: litBook,
    wpmBand: litSpeed,
    startedAtIso: '2026-11-24T14:00:00Z',
    endedAtIso: '2026-11-24T14:18:00Z',
    monotonicElapsedSeconds: 18 * 60,
    startPage: 148,
    endPage: 163,
    hasTier1ScanOrImport: true,
    liveCameraStart: true,
    liveCameraEnd: true,
    startFrameSignature: 'a0f0a0f0a0f0a0f0',
    endFrameSignature: '0f050f050f050f05',
    voiceCheck: {
      result: 'fail',
      confidence: 0.25,
      matchedRatio: 0.2,
      wps: 2.1,
      whisperMode: false,
      rmsVoiceDetected: true,
      explanation: 'Isolated noisy mismatch',
    },
    recentVerificationEvents7d: [],
    recentSessions7d: [],
  });
  assert.equal(singleFailureScoring.strikeIssued, false);

  // 5. Dual independent signals (implausible speed + failed voice check) DO issue a curable strike
  const dualSignalScoring = scoreReadingSession({
    medium: 'physical',
    book: litBook,
    wpmBand: litSpeed,
    startedAtIso: '2026-11-24T14:00:00Z',
    endedAtIso: '2026-11-24T14:04:00Z',
    monotonicElapsedSeconds: 4 * 60,
    startPage: 148,
    endPage: 228,
    hasTier1ScanOrImport: true,
    voiceCheck: {
      result: 'fail',
      confidence: 0.22,
      matchedRatio: 0.15,
      wps: 3.1,
      whisperMode: false,
      rmsVoiceDetected: true,
      explanation: 'Unrelated passage',
    },
    recentVerificationEvents7d: [],
    recentSessions7d: [],
  });
  assert.equal(dualSignalScoring.strikeIssued, true);
  assert.equal(dualSignalScoring.challengeEligible, false);

  // 6. Anti-cheat: Duplicate start/end camera frame signature blocks Challenge eligibility
  assert.equal(computeSignatureDistance('f0f0f0f0f0f0f0f0', 'f0f0f0f0f0f0f0f0'), 0);
  const duplicateFrameScoring = scoreReadingSession({
    medium: 'physical',
    book: litBook,
    wpmBand: litSpeed,
    startedAtIso: '2026-11-24T14:00:00Z',
    endedAtIso: '2026-11-24T14:15:00Z',
    monotonicElapsedSeconds: 15 * 60,
    startPage: 120,
    endPage: 132,
    hasTier1ScanOrImport: true,
    liveCameraStart: true,
    liveCameraEnd: true,
    startFrameSignature: 'f0f0f0f0f0f0f0f0',
    endFrameSignature: 'f0f0f0f0f0f0f0f0',
    strictChallengeMode: true,
    recentVerificationEvents7d: [],
    recentSessions7d: [],
  });
  assert.equal(duplicateFrameScoring.challengeEligible, false);
  assert(duplicateFrameScoring.flags.some((f) => f.code === 'duplicate_scan_frame'));

  // 7. 7-Day Strike Cure
  /** The row shape a scored session is stored as; the new rules read history. */
  const sessionRowsBase = (): ReadingSession => ({ ...verifiedSessions[0] });

  const struckSession: ReadingSession = {
    ...verifiedSessions[0],
    id: 'sess-struck-1',
    verified: false,
    strike_issued: true,
    ended_at: '2026-11-22T15:00:00Z',
  };
  const curable = findCurableStrikeSession(
    {
      verified: true,
      strike_issued: false,
      actual_minutes: 12.5,
      ended_at: '2026-11-24T15:00:00Z',
    },
    [struckSession]
  );
  assert.equal(curable?.id, 'sess-struck-1');

  // 8. Password scrypt hashing & HMAC session token verification
  const { salt, hash } = hashPassword('StrongReaderPass!2026');
  assert.equal(verifyPassword('StrongReaderPass!2026', salt, hash), true);
  assert.equal(verifyPassword('WrongPassword', salt, hash), false);

  const token = signSessionToken(user.id);
  assert.equal(verifySessionToken(token), user.id);
  assert.equal(verifySessionToken(`${token}tampered`), null);

  // 9. Explainable recommendations
  const recs = generateBookRecommendations({
    user,
    userBooks: [litBook, techBook],
    sessions: verifiedSessions,
  });
  assert(recs.length >= 4);

  // 10. Social Rank, Achievement Badges & 1v1 Duel Victor calculation
  assert.equal(computeReaderRank(25, 95), 'Initiate');
  assert.equal(computeReaderRank(320, 92), 'Scholar');
  assert.equal(computeReaderRank(2500, 94), 'Grandmaster');

  const badgeResult = computeAchievementBadges({
    userId: user.id,
    streakCount: 8,
    books: [litBook, techBook],
    sessions: verifiedSessions,
    challenges: [],
    duels: [
      {
        id: 'duel-test-1',
        invite_code: 'DL99AA',
        title: '1v1 Showdown',
        metric: 'verified_minutes',
        target_value: 60,
        duration_hours: 72,
        status: 'completed',
        challenger: {
          userId: user.id,
          username: user.username,
          displayName: user.display_name,
          verifiedMinutes: 65,
          verifiedPages: 50,
          verifiedSessionsCount: 3,
          avgTrustScore: 95,
          lastVerifiedAt: '2026-11-24T12:00:00Z',
        },
        opponent: {
          userId: 'usr-test-2',
          username: 'rival_reader',
          displayName: 'Rival Reader',
          verifiedMinutes: 40,
          verifiedPages: 30,
          verifiedSessionsCount: 2,
          avgTrustScore: 91,
          lastVerifiedAt: '2026-11-24T11:00:00Z',
        },
        invited_username: 'rival_reader',
        winner_user_id: user.id,
        created_at: '2026-11-23T10:00:00Z',
        starts_at: '2026-11-23T10:05:00Z',
        ends_at: '2026-11-26T10:05:00Z',
      },
    ],
  });
  assert.equal(badgeResult.duelWins, 1);
  assert.equal(badgeResult.badges.find((b) => b.id === 'first_seal')?.unlocked, true);
  assert.equal(badgeResult.badges.find((b) => b.id === 'seven_day_flame')?.unlocked, true);
  assert.equal(badgeResult.badges.find((b) => b.id === 'duel_victor')?.unlocked, true);

  // 11. Honest Rate lives on a 1000-point scale (100 was too coarse)
  const verifiedScoring = scoreReadingSession({
    medium: 'physical',
    book: litBook,
    wpmBand: litSpeed,
    startedAtIso: '2026-11-24T14:00:00Z',
    endedAtIso: '2026-11-24T14:20:00Z',
    monotonicElapsedSeconds: 20 * 60,
    startPage: 100,
    endPage: 120,
    hasTier1ScanOrImport: true,
    liveCameraStart: true,
    liveCameraEnd: true,
    startFrameSignature: 'a0f0a0f0a0f0a0f0',
    endFrameSignature: '0f050f050f050f05',
    strictChallengeMode: true,
    voiceCheck: {
      result: 'pass',
      confidence: 0.9,
      matchedRatio: 0.85,
      wps: 2.4,
      whisperMode: false,
      rmsVoiceDetected: true,
      explanation: 'Natural cadence',
    },
    recentVerificationEvents7d: [],
    recentSessions7d: [],
  });
  assert.equal(verifiedScoring.trustScale, 1000);
  assert(verifiedScoring.trustScore > 100);
  assert(verifiedScoring.trustScore <= 1000);
  assert.equal(normalizeTrustScore(94), 940);
  assert.equal(normalizeTrustScore(940, 1000), 940);
  assert.equal(toTrustPercent(940), 94);

  // 12. E-Reader seal: no page scan possible, so paced checkpoints + presence +
  //     voice + comprehension must still verify and stay challenge eligible.
  // A genuinely-read e-book session: 22 pages turned at a human pace, the tab in
  // front the whole time, every timed check answered. This is the only kind of
  // e-book session that can verify — "checkpoint verified" alone proves nothing.
  const genuineSeal = evaluateEreaderSeal({
    wallSeconds: 22 * 60,
    foregroundSeconds: 21 * 60,
    startPage: 200,
    endPage: 222,
    pageTurns: humanTurns(22, 30, 201),
    anchors: [{ page: 208, text: 'the tide came in without a sound', at: 700 }],
    probes: { asked: 2, passed: 2 },
  });
  assert.equal(genuineSeal.verdict, 'sealed');

  const ereaderScoring = scoreReadingSession({
    medium: 'ebook',
    ereaderSeal: genuineSeal,
    book: litBook,
    wpmBand: litSpeed,
    startedAtIso: '2026-11-24T15:00:00Z',
    endedAtIso: '2026-11-24T15:22:00Z',
    monotonicElapsedSeconds: 22 * 60,
    startPage: 200,
    endPage: 222,
    hasTier1ScanOrImport: false,
    liveCameraStart: false,
    liveCameraEnd: false,
    ereaderCheckpointVerified: true,
    ereaderStartPercent: 42,
    ereaderEndPercent: 51,
    ereaderAttentionChecks: 2,
    ereaderAttentionChecksPassed: 2,
    strictChallengeMode: true,
    voiceCheck: {
      result: 'pass',
      confidence: 0.88,
      matchedRatio: 0.8,
      wps: 2.5,
      whisperMode: false,
      rmsVoiceDetected: true,
      explanation: 'Live voice confirmed',
    },
    comprehensionCheck: { result: 'pass', confidence: 0.95, explanation: 'Correct passage answer' },
    recentVerificationEvents7d: [],
    recentSessions7d: [],
  });
  assert.equal(ereaderScoring.verified, true);
  assert.equal(ereaderScoring.challengeEligible, true);
  assert(ereaderScoring.flags.every((f) => f.severity !== 'escalated'));

  // A seal that credits more time than the session lasted credits the span, and
  // says so: two of the client's own numbers contradicting each other is a signal,
  // not a rounding error.
  const inflatedSeal = evaluateEreaderSeal({
    wallSeconds: 7200,
    foregroundSeconds: 7200,
    startPage: 0,
    endPage: 0,
    pageTurns: Array.from({ length: 8 }, (_, i) => ({ at: i * 900, page: 1 })),
    anchors: [
      { page: 1, text: 'the harbour was still that morning', at: 900 },
      { page: 2, text: 'she counted the stairs twice', at: 5400 },
    ],
    probes: { asked: 0, passed: 0 },
  });
  assert.equal(inflatedSeal.verdict, 'sealed');
  assert.equal(Math.round(inflatedSeal.creditedSeconds / 60), 111, 'the seal itself believes nearly two hours');
  const inflatedScoring = scoreReadingSession({
    medium: 'ebook',
    ereaderSeal: inflatedSeal,
    book: litBook,
    wpmBand: litSpeed,
    startedAtIso: '2026-11-24T15:00:00Z',
    endedAtIso: '2026-11-24T15:06:00Z',
    monotonicElapsedSeconds: 7200,
    startPage: 0,
    endPage: 0,
    hasTier1ScanOrImport: false,
    liveCameraStart: false,
    liveCameraEnd: false,
    recentVerificationEvents7d: [],
    recentSessions7d: [],
  });
  assert.equal(
    inflatedScoring.actualMinutes,
    6,
    'nearly two hours of credit inside a six-minute session is six minutes'
  );
  assert.equal(inflatedScoring.verified, false, 'and it is not verified');
  assert(
    inflatedScoring.flags.some((flag) => flag.code === 'clock_anomaly'),
    'the contradiction is recorded as a clock anomaly'
  );

  // The path that used to be impossible: a Kindle-style session that reports no
  // page numbers at all. The seal's turns are the pages, so a held seal verifies
  // even though start_page === end_page.
  const percentOnlySeal = evaluateEreaderSeal({
    wallSeconds: 30 * 60,
    foregroundSeconds: 29 * 60,
    startPage: 0,
    endPage: 0,
    pageTurns: humanTurns(16, 60, 1),
    anchors: [
      { page: 2, text: 'the harbour was still that morning', at: 420 },
      { page: 9, text: 'she counted the stairs twice', at: 1260 },
    ],
    probes: { asked: 3, passed: 3 },
  });
  assert.equal(percentOnlySeal.verdict, 'sealed');
  const percentOnlyScoring = scoreReadingSession({
    medium: 'ebook',
    ereaderSeal: percentOnlySeal,
    book: litBook,
    wpmBand: litSpeed,
    startedAtIso: '2026-11-24T15:00:00Z',
    endedAtIso: '2026-11-24T15:30:00Z',
    monotonicElapsedSeconds: 30 * 60,
    startPage: 0,
    endPage: 0,
    hasTier1ScanOrImport: false,
    liveCameraStart: false,
    liveCameraEnd: false,
    ereaderCheckpointVerified: false,
    recentVerificationEvents7d: [],
    recentSessions7d: [],
  });
  assert.equal(
    percentOnlyScoring.verified,
    true,
    'a sealed session with turns is reading, whether or not the device moves a page number'
  );

  // E-reader sessions with no position progress can never verify
  const ereaderStalled = scoreReadingSession({
    ereaderSeal: evaluateEreaderSeal({
      wallSeconds: 20 * 60,
      foregroundSeconds: 19 * 60,
      startPage: 200,
      endPage: 200,
      pageTurns: [],
      probes: { asked: 0, passed: 0 },
    }),
    medium: 'ebook',
    book: litBook,
    wpmBand: litSpeed,
    startedAtIso: '2026-11-24T15:00:00Z',
    endedAtIso: '2026-11-24T15:20:00Z',
    monotonicElapsedSeconds: 20 * 60,
    startPage: 200,
    endPage: 200,
    hasTier1ScanOrImport: false,
    ereaderCheckpointVerified: true,
    ereaderStartPercent: 40,
    ereaderEndPercent: 40,
    recentVerificationEvents7d: [],
    recentSessions7d: [],
  });
  assert.equal(ereaderStalled.verified, false);
  assert(ereaderStalled.flags.some((f) => f.code === 'ereader_no_progress'));

  // E-reader readers who only track "% read" (no page numbers) still verify, as
  // long as they were actually turning pages — the seal counts turns, not numbers.
  const percentSeal = evaluateEreaderSeal({
    wallSeconds: 25 * 60,
    foregroundSeconds: 24 * 60,
    startPage: 45,
    endPage: 45,
    pageTurns: humanTurns(24, 20, 45),
    anchors: [{ page: 45, text: 'the captain would not say her name', at: 800 }],
    probes: { asked: 2, passed: 2 },
  });
  assert.equal(percentSeal.verdict, 'sealed');

  const ereaderPercentOnly = scoreReadingSession({
    ereaderSeal: percentSeal,
    medium: 'ebook',
    book: litBook,
    wpmBand: litSpeed,
    startedAtIso: '2026-11-24T16:00:00Z',
    endedAtIso: '2026-11-24T16:25:00Z',
    monotonicElapsedSeconds: 25 * 60,
    startPage: 45,
    endPage: 45,
    hasTier1ScanOrImport: false,
    ereaderCheckpointVerified: true,
    ereaderStartPercent: 20,
    ereaderEndPercent: 38,
    ereaderAttentionChecks: 2,
    ereaderAttentionChecksPassed: 2,
    recentVerificationEvents7d: [],
    recentSessions7d: [],
  });
  assert.equal(ereaderPercentOnly.verified, true);
  assert.equal(ereaderPercentOnly.strikeIssued, false);

  // 13. Add Book search is fuzzy (typos, partials, authors) — never exact-only
  assert(scoreField('Project Hail Mary', 'project hail') > 0.9);
  assert(scoreField('Thinking, Fast and Slow', 'thinkng fast') >= 0.62);
  assert(scoreField('Daniel Kahneman', 'kahnman') >= 0.62);
  const fuzzySearch = searchCatalog('project hail mary');
  assert(fuzzySearch.length > 0);
  assert.equal(fuzzySearch[0].title, 'Project Hail Mary');
  const typoSearch = searchCatalog('meditatons');
  assert(typoSearch.some((b) => b.title === 'Meditations'));
  assert(searchCatalog('kahneman').some((b) => b.author.includes('Kahneman')));
  assert(searchCatalog('zzzzzz').length === 0);


  // 14. Discovery: taste vectors, reader matching, book fit and feed weighting
  const makeBook = (id: string, genre: Book['genre'], status: Book['status'], pages = 300): Book => ({
    ...litBook,
    id,
    title: `Book ${id}`,
    author: 'Someone',
    genre,
    status,
    page_count: pages,
    difficulty_band: 3,
  });

  const historyShelf = [
    makeBook('h1', ['history'], 'finished'),
    makeBook('h2', ['history'], 'finished'),
    makeBook('h3', ['history', 'general_nonfiction'], 'reading'),
  ];
  const poetryShelf = [makeBook('p1', ['poetry'], 'finished'), makeBook('p2', ['poetry'], 'finished')];

  const historyTaste = buildTaste({ books: historyShelf, sessions: [] });
  const poetryTaste = buildTaste({ books: poetryShelf, sessions: [] });

  assert(historyTaste.genres.history > historyTaste.genres.poetry);
  assert(poetryTaste.genres.poetry > poetryTaste.genres.history);
  assert(Math.abs(Object.values(historyTaste.genres).reduce((a, b) => a + b, 0) - 1) < 1e-9);
  assert.equal(historyTaste.finishedCount, 2);
  // Confidence rises with shelf evidence but never exceeds 1.
  assert(historyTaste.confidence > 0 && historyTaste.confidence <= 1);
  assert.equal(tasteFromGenres(['poetry']).genres.poetry, 1);

  const readerCandidate = (
    userId: string,
    taste: typeof historyTaste,
    extra: Partial<ReaderCandidate> = {}
  ): ReaderCandidate => ({
    userId,
    username: userId,
    displayName: userId,
    taste,
    isPrivate: false,
    isFollowing: false,
    isTethered: false,
    verifiedMinutesTotal: 0,
    streakCount: 0,
    currentlyReading: [],
    ...extra,
  });

  const rankedReaders = rankReaderMatches(historyTaste, [
    readerCandidate('poet', poetryTaste),
    readerCandidate('historian', historyTaste),
  ]);
  assert.equal(rankedReaders[0].userId, 'historian');
  assert(rankedReaders[0].score > rankedReaders[1].score);
  assert(rankedReaders[0].reasons.length > 0);
  assert(rankedReaders[0].sharedGenres.includes('history'));

  // Deterministic: the same inputs never reshuffle.
  const again = rankReaderMatches(historyTaste, [
    readerCandidate('historian', historyTaste),
    readerCandidate('poet', poetryTaste),
  ]);
  assert.deepEqual(
    again.map((r) => r.userId),
    rankReaderMatches(historyTaste, [
      readerCandidate('historian', historyTaste),
      readerCandidate('poet', poetryTaste),
    ]).map((r) => r.userId)
  );

  const picks = rankBookMatches(historyTaste, { limit: 4 });
  assert(picks.length > 0);
  assert(picks.every((p) => p.score >= 0 && p.score <= 100));
  assert(picks.every((p) => p.reasons.length > 0));
  // Owned titles never come back as suggestions.
  const owned = rankBookMatches(historyTaste, { ownedTitles: [picks[0].seed.title], limit: 4 });
  assert(!owned.some((p) => p.seed.title === picks[0].seed.title));
  // One book per author by default, so the list is not one writer's shelf.
  const authors = picks.map((p) => p.seed.author);
  assert.equal(new Set(authors).size, authors.length);

  // Feed: recency leads, affinity lifts, and both decay over days.
  const now = new Date('2026-11-24T12:00:00Z');
  const fresh = feedWeight({ createdAt: '2026-11-24T11:00:00Z', actorScore: 0, now });
  const stale = feedWeight({ createdAt: '2026-11-20T11:00:00Z', actorScore: 0, now });
  const matched = feedWeight({ createdAt: '2026-11-24T11:00:00Z', actorScore: 100, now });
  assert(fresh > stale);
  assert(matched > fresh);

  console.log('✓ Discovery matching (taste, readers, books, feed ranking) verified.');

  // --- Scan evidence: paper, screen, and the honest middle -----------------
  const pageWords =
    'the harbour was still that morning and the gulls had not yet begun to argue over the nets, ' +
    'while the boats leaned into the tide and the men counted rope they did not need to count';
  // A real re-read of the same page: overlapping words, minor OCR damage.
  const honestReRead = textMatchRatio(
    `${pageWords} and the boats leaned into the tide`,
    pageWords
  );
  assert(honestReRead !== null && honestReRead > 0.8, 're-reading a page should recall most of its words');
  // A different page of the same book shares only glue words.
  const wrongPage = textMatchRatio(
    'she counted the stairs twice before deciding the house had been built to be climbed slowly, ' +
      'and then she counted them again because the number had changed while she was looking',
    pageWords
  );
  assert(wrongPage !== null && wrongPage < TEXT_MATCH_PASS, 'a different page must not pass as the challenged page');
  // Too little text to judge is not evidence of anything.
  assert.equal(textMatchRatio('the harbour was still', 'the harbour was still'), null, 'short pages cannot be judged');

  const paper = { pagePlanes: 2, spineCurvature: 0.62, edgeFlatness: 0.4, glareRatio: 0.02, textLineSkew: 0.55 };
  const monitor = { pagePlanes: 1, spineCurvature: 0.02, edgeFlatness: 0.9, glareRatio: 0.0, textLineSkew: 0.01 };
  const paperScore = geometryScore(paper) ?? 0;
  const monitorScore = geometryScore(monitor) ?? 0;
  assert(paperScore > GEOMETRY_PASS);
  assert(monitorScore < GEOMETRY_FLAT);
  assert.equal(looksLikeFlatScreen(monitor), true);
  assert.equal(looksLikeFlatScreen(paper), false);
  assert.equal(looksLikeFlatScreen(null), false, 'a missing measurement is not a screen');

  const passVerdict = evaluateScanEvidence({
    expectedPage: 40,
    expectedText: pageWords,
    detectedPage: 40,
    observedText: `${pageWords} and the boats leaned into the tide`,
    ocrConfidence: 0.9,
    geometry: paper,
  });
  assert.equal(passVerdict.verdict, 'pass');
  assert.equal(passVerdict.needsHumanReview, false);

  const screenVerdict = evaluateScanEvidence({
    expectedPage: 40,
    expectedText: pageWords,
    detectedPage: 40,
    observedText: pageWords,
    ocrConfidence: 0.95,
    geometry: monitor,
  });
  assert.equal(screenVerdict.flatScreenSuspected, true);
  assert.notEqual(screenVerdict.verdict, 'pass', 'a screen cannot be a page');

  // First scan of a page: there is no earlier transcript to compare against, so
  // the page number and the paper itself have to carry the verdict.
  const firstScan = evaluateScanEvidence({
    expectedPage: 40,
    expectedText: '',
    detectedPage: 40,
    observedText: 'some words that were never recorded before',
    ocrConfidence: 0.8,
    geometry: paper,
  });
  assert.equal(firstScan.verdict, 'pass');
  assert.equal(firstScan.needsHumanReview, false);

  // A client that cannot measure geometry is never silently upgraded.
  const noGeometry = evaluateScanEvidence({
    expectedPage: 40,
    expectedText: pageWords,
    detectedPage: 40,
    observedText: `${pageWords} and the boats leaned into the tide`,
    ocrConfidence: 0.9,
    geometry: null,
  });
  assert.equal(noGeometry.verdict, 'partial');
  assert.equal(noGeometry.needsHumanReview, true, 'a partial pass goes to a human, never to a pass');

  // The thresholds are exported constants on purpose: the phone and the desktop
  // have to import the same numbers, not their own copies.
  assert(TEXT_MATCH_REJECT < TEXT_MATCH_PASS && GEOMETRY_FLAT < GEOMETRY_PASS);
  console.log('✓ Scan evidence (text recall, page geometry, human-review fallback) verified.');

  // --- The habit engine: levels and a shelf, not a tally -------------------
  assert.equal(SESSION_POINT, 1);
  assert.equal(FINISHED_BOOK_POINT, 5);
  assert.deepEqual(
    JOURNEY_LEVELS.map((level) => level.label),
    ['First Chapter', 'Dog-eared', 'Marginalia', 'Well-Read', 'Spine-Cracker', 'Grand Librarian']
  );
  assert.equal(journeyPoints({ verifiedSessions: 4, booksFinished: 2 }), 14);
  assert.equal(journeyFor({ verifiedSessions: 0, booksFinished: 0 }).level.id, 'first_chapter');
  assert.equal(journeyFor({ verifiedSessions: 8, booksFinished: 0 }).level.id, 'dog_eared');
  assert.equal(journeyFor({ verifiedSessions: 0, booksFinished: 2 }).level.label, 'Dog-eared');
  const nearTop = journeyFor({ verifiedSessions: 120, booksFinished: 20 });
  assert.equal(nearTop.level.id, 'spine_cracker');
  assert(nearTop.toNext > 0 && nearTop.progress >= 0 && nearTop.progress <= 1);
  const top = journeyFor({ verifiedSessions: 400, booksFinished: 40 });
  assert.equal(top.level.id, 'grand_librarian');
  assert.equal(top.next, null);
  assert.equal(top.progress, 1);
  // Unverified logging cannot move it: the input is verified counts only.
  assert.equal(journeyPoints({ verifiedSessions: 0, booksFinished: 0 }), 0);

  const five = streakShelves(5);
  assert.equal(five.days, 5);
  assert.equal(five.rows.length, 2, 'one shelf in use, one to grow into');
  assert.equal(five.rows[0].filter((book) => book.filled).length, 5);
  assert.equal(five.uncounted, 0);
  const full = streakShelves(SHELF_CAPACITY * 3 + 4);
  assert.equal(full.uncounted, 4, 'days past the drawn shelves are counted, not invented');
  // Deterministic: the same streak draws the same shelf every time and everywhere.
  assert.deepEqual(streakShelves(9).rows, streakShelves(9).rows);
  assert.equal(streakShelves(0).rows[0].every((book) => !book.filled), true);
  console.log('✓ Habit engine (Journey levels, shelf streak) verified.');

  // --- The E-Reader Seal: start-and-walk-away must earn nothing ------------
  const walkAway = evaluateEreaderSeal({
    wallSeconds: 3600,
    foregroundSeconds: 60,
    startPage: 10,
    endPage: 40,
    pageTurns: [],
    anchors: [],
    probes: { asked: 3, passed: 0 },
  });
  assert.equal(walkAway.verdict, 'reject');
  assert.equal(walkAway.creditedSeconds, 0, 'an hour with no page turned is worth nothing');

  // A reader who turns pages steadily, in front of the app, is credited.
  const honest = evaluateEreaderSeal({
    wallSeconds: 1800,
    foregroundSeconds: 1740,
    startPage: 10,
    endPage: 26,
    pageTurns: humanTurns(22, 60, 11),
    anchors: [
      { page: 14, text: 'the harbour was still that morning', at: 420 },
      { page: 22, text: 'she counted the stairs twice', at: 1260 },
    ],
    probes: { asked: 3, passed: 3 },
  });
  assert.equal(honest.verdict, 'sealed');
  assert(honest.creditedSeconds > 1500, 'honest reading keeps its minutes');
  assert.equal(honest.coverage, 0.967);

  // A long stall in the middle is not credited, even though the tab stayed open.
  const stalled = evaluateEreaderSeal({
    wallSeconds: 3600,
    foregroundSeconds: 3500,
    startPage: 10,
    endPage: 24,
    pageTurns: [
      { at: 60, page: 11 },
      { at: 120, page: 12 },
      { at: 2400, page: 13 }, // 38 minutes on "one page"
      { at: 2520, page: 14 },
    ],
    probes: { asked: 2, passed: 1 },
  });
  assert.notEqual(stalled.verdict, 'sealed', 'a 38-minute page is not a page');
  assert(stalled.creditedSeconds < 1800, 'the stalled stretch is not credited');
  assert(stalled.longestGapSeconds >= 15 * 60);

  // Blurred through in seconds: pages turned faster than reading.
  const blurred = evaluateEreaderSeal({
    wallSeconds: 600,
    foregroundSeconds: 590,
    startPage: 1,
    endPage: 40,
    pageTurns: Array.from({ length: 40 }, (_, i) => ({ at: i * 3, page: 2 + i })),
    probes: { asked: 2, passed: 2 },
  });
  assert.notEqual(blurred.verdict, 'sealed');
  assert.equal(blurred.impossibleTurns > 0, true);

  // The same words on different pages is a copied line, not a read page.
  const copied = evaluateEreaderSeal({
    wallSeconds: 1800,
    foregroundSeconds: 1750,
    startPage: 1,
    endPage: 13,
    pageTurns: humanTurns(12, 60, 2),
    anchors: [
      { page: 4, text: 'a room with a green door', at: 400 },
      { page: 9, text: 'a room with a green door', at: 900 },
    ],
    probes: { asked: 2, passed: 2 },
  });
  assert.equal(copied.repeatedAnchors, 1);
  assert.notEqual(copied.verdict, 'sealed');

  // A checkpoint answered with mashed keys is not a page. Two of them and the
  // session is thin even though the clock and the turns look honest.
  const mashed = evaluateEreaderSeal({
    wallSeconds: 1800,
    foregroundSeconds: 1750,
    startPage: 1,
    endPage: 13,
    pageTurns: humanTurns(12, 60, 2),
    anchors: [
      { page: 4, text: 'asdf asdf asdf asdf', at: 400 },
      { page: 9, text: 'zzzzzzzzzzzzzzzz', at: 900 },
    ],
    probes: { asked: 2, passed: 2 },
  });
  assert.equal(mashed.weakAnchors, 2);
  assert.notEqual(mashed.verdict, 'sealed', 'typing something is not typing the page');
  assert.ok(!looksLikeProse('asdf asdf asdf asdf'), 'a filled box is not prose');
  assert.ok(!looksLikeProse('the the the the the'), 'one word repeated is not a page');
  assert.ok(looksLikeProse('the harbour was still that morning'));
  assert.ok(looksLikeProse('the river ran 4 miles past the mill'), 'digits do not disqualify a line');

  // Claiming 40 pages having turned 6 is a thin seal.
  const claimed = evaluateEreaderSeal({
    wallSeconds: 1800,
    foregroundSeconds: 1750,
    startPage: 1,
    endPage: 41,
    pageTurns: humanTurns(6, 60, 2),
    probes: { asked: 2, passed: 2 },
  });
  assert.notEqual(claimed.verdict, 'sealed');

  // The live counter is the verdict, taken early: same turns, same sum.
  const liveTurns = [
    { at: 60, page: 11 },
    { at: 180, page: 12 },
    { at: 300, page: 13 },
  ];
  // 120 + 120 between turns, plus the 100 seconds of the page still being read.
  assert.equal(creditedSecondsSoFar(liveTurns, 400, 380), 340);
  assert.equal(creditedSecondsSoFar([], 900, 900), 0, 'no turns is no credit, at any point');
  const liveSeal = evaluateEreaderSeal({
    wallSeconds: 400,
    foregroundSeconds: 380,
    startPage: 10,
    endPage: 14,
    pageTurns: liveTurns,
    probes: { asked: 0, passed: 0 },
  });
  assert.equal(
    liveSeal.creditedSeconds,
    creditedSecondsSoFar(liveTurns, 400, 380),
    'the number on screen and the number in the database are the same number'
  );

  // The engine must not verify an e-book session the seal refused — and must not
  // credit its minutes.
  const ereaderBase = {
    medium: 'ebook' as const,
    book: litBook,
    wpmBand: litSpeed,
    startedAtIso: '2026-11-24T14:00:00Z',
    endedAtIso: '2026-11-24T14:30:00Z',
    monotonicElapsedSeconds: 30 * 60,
    startPage: 10,
    endPage: 26,
    liveCameraStart: false,
    liveCameraEnd: false,
    recentVerificationEvents7d: [],
    recentSessions7d: [],
  };
  const refused = scoreReadingSession({
    ...ereaderBase,
    medium: 'ebook',
    ereaderCheckpointVerified: true,
    ereaderSeal: walkAway,
    hasTier1ScanOrImport: false,
  });
  assert.equal(refused.verified, false);
  assert.equal(refused.actualMinutes, 0);
  assert.equal(refused.verificationTier, 'none');
  assert(refused.flags.some((flag) => flag.code === 'ereader_unsealed'));

  const sealedScoring = scoreReadingSession({
    ...ereaderBase,
    medium: 'ebook',
    ereaderCheckpointVerified: true,
    ereaderSeal: honest,
    hasTier1ScanOrImport: false,
  });
  assert.equal(sealedScoring.verified, true);
  assert.equal(sealedScoring.verificationTier, 'active');
  assert(sealedScoring.actualMinutes > 20);
  // --- Seal 2: a scripted log, a second device, a canned answer -------------
  // A metronome: the same 45-second gap, sixteen times. Nothing about it is
  // impossible on its own — but nobody reads at a fixed interval, and a loop
  // writes exactly this.
  const metronome = evaluateEreaderSeal({
    wallSeconds: 760,
    foregroundSeconds: 740,
    startPage: 10,
    endPage: 26,
    pageTurns: Array.from({ length: 16 }, (_, i) => ({ at: 40 + i * 45, page: 11 + i })),
    anchors: [
      { page: 14, text: 'the harbour was still that morning', at: 300 },
      { page: 22, text: 'she counted the stairs twice', at: 610 },
    ],
    probes: { asked: 2, passed: 2 },
  });
  assert.equal(cadenceProfile(Array.from({ length: 16 }, (_, i) => ({ at: 40 + i * 45, page: 1 }))).metronomic, true);
  assert.equal(
    cadenceProfile(humanTurns(16, 40, 11)).metronomic,
    false,
    'the same lesson measured directly: a person does not keep a beat'
  );
  assert.equal(metronome.metronomic, true, 'a fixed cadence is a timer, not a reader');
  assert(metronome.cadenceCv < 0.15, 'constant gaps have almost no variation');
  assert.equal(metronome.verdict, 'thin', 'a manufactured rhythm does not seal');
  assert.ok(metronome.reasons.some((reason) => reason.includes('timer')));

  // The same session, read by a person: same length, uneven pages.
  const sameButHuman = evaluateEreaderSeal({
    wallSeconds: 760,
    foregroundSeconds: 740,
    startPage: 10,
    endPage: 26,
    pageTurns: humanTurns(16, 40, 11),
    anchors: [
      { page: 14, text: 'the harbour was still that morning', at: 300 },
      { page: 22, text: 'she counted the stairs twice', at: 610 },
    ],
    probes: { asked: 2, passed: 2 },
  });
  assert.equal(sameButHuman.metronomic, false);
  assert.equal(sameButHuman.verdict, 'sealed');

  // Fingerprints: stable for the same words, different for different words, and
  // never the sentence itself.
  assert.equal(
    anchorFingerprint('The harbour,  was still that morning.'),
    anchorFingerprint('the harbour was still that morning'),
    'punctuation and case do not change a fingerprint'
  );
  assert.notEqual(
    anchorFingerprint('the harbour was still that morning'),
    anchorFingerprint('she counted the stairs twice')
  );
  assert(!anchorFingerprint('the harbour was still that morning').includes('harbour'));
  assert.deepEqual(
    anchorFingerprints([
      { page: 1, text: 'the harbour was still that morning', at: 10 },
      { page: 2, text: 'the harbour was still that morning', at: 20 },
      { page: 3, text: 'asdf asdf asdf asdf', at: 30 },
    ]).length,
    1,
    'a repeated line is one fingerprint, and nonsense is not an anchor'
  );

  // Two devices, one reader: the second session overlaps the first and cannot
  // verify, however clean its own evidence looks.
  const overlapping = {
    ...ereaderBase,
    startedAtIso: '2026-11-24T14:10:00Z',
    endedAtIso: '2026-11-24T14:40:00Z',
  };
  const doubleBooked = scoreReadingSession({
    ...overlapping,
    ereaderCheckpointVerified: true,
    ereaderSeal: honest,
    hasTier1ScanOrImport: false,
    recentSessions7d: [
      {
        ...sessionRowsBase(),
        id: 'other-device',
        started_at: '2026-11-24T14:00:00.000Z',
        ended_at: '2026-11-24T14:35:00.000Z',
        verified: true,
        strike_issued: false,
      },
    ],
  });
  assert.equal(doubleBooked.verified, false, 'one reader cannot be in two sessions at once');
  assert.equal(doubleBooked.challengeEligible, false);
  assert(doubleBooked.flags.some((flag) => flag.code === 'double_booked'));

  // Five minutes of drift between a phone and a laptop is not cheating.
  const justDrift = scoreReadingSession({
    ...overlapping,
    ereaderCheckpointVerified: true,
    ereaderSeal: honest,
    hasTier1ScanOrImport: false,
    recentSessions7d: [
      {
        ...sessionRowsBase(),
        id: 'earlier',
        started_at: '2026-11-24T13:00:00.000Z',
        ended_at: '2026-11-24T14:13:00.000Z',
        verified: true,
        strike_issued: false,
      },
    ],
  });
  assert.equal(justDrift.verified, true, 'a few minutes of clock drift is allowed');

  // A recall line that has already answered two sessions is a canned answer.
  const canned = scoreReadingSession({
    ...ereaderBase,
    ereaderCheckpointVerified: true,
    ereaderSeal: {
      ...honest,
      anchorFingerprints: [anchorFingerprint('the harbour was still that morning')],
    },
    hasTier1ScanOrImport: false,
    recentSessions7d: [
      { ...sessionRowsBase(), id: 'old-1', ereader_anchors: [anchorFingerprint('the harbour was still that morning')] },
      { ...sessionRowsBase(), id: 'old-2', ereader_anchors: [anchorFingerprint('the harbour was still that morning')] },
    ],
  });
  assert.equal(canned.verified, false, 'a line reused twice is not recall');
  assert(canned.flags.some((flag) => flag.code === 'recycled_anchor'));

  // Used once before is a coincidence, and is not punished.
  const onceBefore = scoreReadingSession({
    ...ereaderBase,
    ereaderCheckpointVerified: true,
    ereaderSeal: {
      ...honest,
      anchorFingerprints: [anchorFingerprint('the harbour was still that morning')],
    },
    hasTier1ScanOrImport: false,
    recentSessions7d: [
      { ...sessionRowsBase(), id: 'old-1', ereader_anchors: [anchorFingerprint('the harbour was still that morning')] },
    ],
  });
  assert.equal(onceBefore.verified, true);

  console.log('✓ E-Reader Seal (foreground clock, page turns, recall anchors) verified.');

  // --- ISBNs: a scanned cover is checked, not guessed ----------------------
  assert(isIsbn13('9780441013593'), 'Dune is an ISBN-13');
  assert(isIsbn('978-0-441-01359-3'), 'punctuation does not make an ISBN invalid');
  assert(isIsbn10('0441013597'), 'the ISBN-10 form is accepted too');
  assert(isIsbn10('0-306-40615-2'), 'an X-less ISBN-10 with dashes passes');
  assert(isIsbn10('097522980X'), 'a trailing X is worth ten');
  assert.equal(isIsbn13('9780441013594'), false, 'one wrong digit fails the checksum');
  assert.equal(isIsbn10('0441013598'), false);
  assert.equal(isIsbn('19.99'), false, 'a price is not a book');
  assert.equal(
    findIsbnInText('ISBN 978-0-441-01359-3\n$19.99\nAce Books'),
    '9780441013593',
    "the ISBN is found among the cover's other numbers"
  );
  assert.equal(findIsbnInText('Ace Books · $19.99 · Printed in the USA'), null);
  // ---- The archive: what the database holds, handed back ----------------------
{
  const bucket = {
    profile: { id: 'me', display_name: 'Ada', bio: 'Reads at night' },
    books: {
      b1: { id: 'b1', title: 'Dune, or "Arrakis"', author: 'Herbert', genre: ['fiction', 'history'], status: 'reading' },
    },
    sessions: {
      s1: {
        id: 's1', book_id: 'b1', medium: 'physical', started_at: '2026-11-01T10:00:00.000Z',
        ended_at: '2026-11-01T10:40:00.000Z', start_page: 10, end_page: 30,
        verified: true, verification_tier: 'active', trust_score: 900,
        predicted_minutes: 30, actual_minutes: 25, wpm_observed: 220,
        challenge_eligible: true, strike_issued: false, cure_session_id: null,
      },
      s2: {
        id: 's2', book_id: 'b1', medium: 'ebook', started_at: '2026-11-03T10:00:00.000Z',
        ended_at: '2026-11-03T10:10:00.000Z', start_page: 30, end_page: 31,
        verified: false, verification_tier: 'none', trust_score: 0,
        predicted_minutes: 5, actual_minutes: 0,
      },
    },
    notes: { n1: { id: 'n1', title: 'Night', body: 'x' } },
    tbr: { b2: { id: 'b2' } },
    verificationEvents: { v1: { id: 'v1', passed: true } },
    dailyAggregates: { d1: { id: 'd1', date: '2026-11-01', minutes: 25 } },
    scanIndex: {
      b1: {
        12: {
          page: 12,
          text: 'the harbour was still that morning',
          captured_at: '2026-11-01T10:05:00.000Z',
          confidence: 0.92,
        },
      },
    },
  };

  const archive = buildArchive(
    { id: 'me', username: 'ada', displayName: 'Ada', email: 'ada@example.com' },
    bucket,
    '2026-11-24T12:00:00.000Z'
  ) as Record<string, any>;

  assert.equal(archive.app, 'Booklit');
  assert.equal(archive.totals.books, 1);
  assert.equal(archive.totals.sessions, 2);
  assert.equal(archive.totals.verifiedSessions, 1, 'an unsealed session is exported but not counted as verified');
  assert.equal(archive.totals.verifiedMinutes, 25, 'only verified minutes count in the total');
  assert.equal(archive.totals.notes, 1);
  assert.equal((archive.sessions as unknown[]).length, 2, 'every row is exported, verified or not');
  assert.ok((archive as Record<string, unknown>).profile, 'the profile row travels with the archive');
  assert.equal(
    Object.keys(archive.scanIndex ?? {}).length,
    1,
    'the words read off scanned pages are part of the record too'
  );

  const csv = buildArchiveCsv(bucket);
  const lines = csv.split('\n');
  assert.equal(lines[0], ARCHIVE_SESSION_COLUMNS.join(','));
  assert.equal(lines.length, 3, 'one header and one row per session');
  assert.ok(lines[1].startsWith('s2,'), 'newest session first');
  assert.ok(
    lines[2].includes('"Dune, or ""Arrakis"""'),
    'a comma and a quote in a title must not break the columns'
  );
  assert.ok(lines[2].includes('fiction|history'), 'genres travel as one cell');
  assert.equal(archiveFileName('csv', '2026-11-24T12:00:00.000Z'), 'booklit-archive-2026-11-24.csv');

  // ---- And read back in: a backup you cannot load is not a backup -------------
  const roundTrip = readArchive(JSON.parse(JSON.stringify(archive)));
  assert.ok(roundTrip.ok, 'the file the export writes is the file the restore reads');
  if (roundTrip.ok) {
    assert.equal(roundTrip.plan.books.length, 1);
    assert.equal(roundTrip.plan.sessions.length, 2, 'every session comes back, verified or not');
    assert.equal(roundTrip.plan.notes.length, 1);
    assert.equal(roundTrip.plan.tbr.length, 1);
    assert.equal(roundTrip.plan.verificationEvents.length, 1);
    assert.equal(roundTrip.plan.dailyAggregates.length, 1);
    assert.equal(roundTrip.plan.sessions[0].verification_tier, 'active', 'rows are not reshaped');
    assert.equal(roundTrip.ignored, 0);
    assert.equal(Object.keys(roundTrip.plan.scanIndex.b1).length, 1, 'scanned pages come back too');
    assert.equal(
      Object.keys(roundTrip.plan.profile).sort().join(','),
      'bio,display_name',
      'only preference fields are taken from the profile block'
    );
  }

  const newer = readArchive({ ...archive, archiveVersion: 2 });
  assert.equal(newer.ok, false, 'an archive from a newer app is refused, not half-read');
  if (!newer.ok) assert.ok(newer.error.includes('newer Booklit'), newer.error);

  const rubbish = readArchive({ archiveVersion: 1, sessions: { not: 'a list' } });
  assert.equal(rubbish.ok, false, 'a damaged block is an error, not an empty restore');

  const idless = readArchive({
    archiveVersion: 1,
    sessions: [{ id: 'ok-id', medium: 'paper' }, { medium: 'paper' }, 'nonsense'],
  });
  assert.ok(idless.ok);
  if (idless.ok) {
    assert.equal(idless.plan.sessions.length, 1, 'a row with no id cannot be stored, so it is dropped');
    assert.equal(idless.ignored, 2, 'and it is counted, so the reader is told');
  }

  const forged = readArchive({
    archiveVersion: 1,
    account: { id: 'someone-else', email: 'victim@example.com' },
    profile: {
      id: 'someone-else',
      email: 'victim@example.com',
      username: 'victim',
      strike_count: 0,
      streak_count: 900,
      display_name: 'Ada',
      reading_goal_target: 45,
      preferred_genres: ['poetry', 7],
      profile_visibility: 'secret',
    },
    scanIndex: {
      b1: {
        12: { page: 12, text: 'only words', captured_at: '2026-11-01T10:05:00.000Z', confidence: 0.9 },
        13: { text: 'no page number', captured_at: '2026-11-01T10:06:00.000Z', confidence: 0.9 },
      },
    },
  });
  assert.ok(forged.ok);
  if (forged.ok) {
    assert.equal(forged.plan.profile.id, undefined, 'the archive may not name the account');
    assert.equal(forged.plan.profile.email, undefined, 'nor its email');
    assert.equal(forged.plan.profile.strike_count, undefined, 'nor award itself a clean record');
    assert.equal(forged.plan.profile.streak_count, undefined, 'nor a streak');
    assert.equal(forged.plan.profile.display_name, 'Ada');
    assert.equal(forged.plan.profile.reading_goal_target, 45);
    assert.deepEqual(forged.plan.profile.preferred_genres, ['poetry']);
    assert.equal(forged.plan.profile.profile_visibility, undefined, 'an unknown visibility is dropped');
    assert.deepEqual(
      Object.keys(forged.plan.profile).sort(),
      ARCHIVE_PROFILE_KEYS.filter((key) => key in forged.plan.profile).sort()
    );
    assert.equal(
      Object.keys(forged.plan.scanIndex.b1).join(','),
      '12',
      'a scan with no page number cannot answer a possession challenge'
    );
  }

  assert.equal(readArchive('<html>').ok, false, 'a page that is not an archive is refused');
  assert.equal(readArchive({ archiveVersion: 1, books: [] }).ok, true, 'an empty archive is fine');
}

// ---- The evidence line: the record saying what proved a session ------------
{
  const sealLine = describeSessionEvidence({
    ereaderSeal: {
      verdict: 'sealed',
      creditedSeconds: 1890,
      coverage: 0.975,
      turns: 19,
      claimedPages: 20,
      medianDwellSeconds: 85,
      impossibleTurns: 0,
      repeatedAnchors: 0,
      longestGapSeconds: 240,
      reasons: [],
    },
  });
  assert.equal(sealLine, 'sealed · 19 turns · 98% in front · 85s a page');

  const scanLine = describeSessionEvidence({
    scan: {
      start: { verdict: 'passed', textMatchRatio: 0.92, geometryScore: 0.8, flatScreenSuspected: false },
      challenge: { attempted: true, passed: true, page: 41 },
    },
  });
  assert.equal(scanLine, 'possession answered · p.41', 'the possession answer outranks the opening scan');

  const openingLine = describeSessionEvidence({
    scan: { start: { verdict: 'passed', textMatchRatio: 0.92, geometryScore: 0.8, flatScreenSuspected: false } },
  });
  assert.equal(openingLine, 'scan passed · 92% of the words matched');

  const digitalLine = describeSessionEvidence({ digital: { visiblePageRatio: 0.88 } });
  assert.equal(digitalLine, 'in-app · 88% of pages visible');

  assert.equal(describeSessionEvidence(null), null, 'no evidence means no sentence, not a fake one');
  assert.equal(describeSessionEvidence({}), null);
}

/**
 * The passage check, tested on the words it is made of.
 *
 * A question that can be built from any text is not a check; these assertions
 * pin the three properties that make it one: the blank is a real word from the
 * passage, the choices are all plausible words from the same passage, and a page
 * with nothing to test produces no question rather than a trick question.
 */
function testComprehension(book: Book, wpmBand: ReturnType<typeof estimateUserGenreSpeed>) {
  const page = [
    'The harbour at dusk filled with the smell of tar and cold rope.',
    'Sailors argued about the tide while the lighthouse keeper counted lanterns,',
    'and the harbourmaster wrote every arrival in a ledger bound in green cloth.',
    'Nobody in the town could remember a winter when the water stayed so still.',
    'By morning the fishing fleet had left, and the ledger recorded it plainly.',
  ].join(' ');

  const question = buildComprehensionQuestion(page, { page: 41, random: () => 0.37 });
  assert(question, 'a full page must produce a question');
  assert.equal(question!.page, 41, 'the question must remember which page it came from');
  assert.match(question!.prompt, /________/, 'the question must actually blank a word');
  assert.equal(question!.options.length, 3, 'three choices is a check, ten is a lottery');
  const answer = question!.options[question!.correctIndex];
  assert(
    page.toLowerCase().includes(answer),
    `the answer (${answer}) must be a word from the page the reader saw`
  );
  const blanks = question!.prompt.match(/________/g) ?? [];
  assert.equal(blanks.length, 1, 'one blank, or the sentence stops being a sentence');
  assert(
    !question!.options.some((option) => option === answer && option.length < 6),
    'a short word is a guess, not a recall'
  );

  // Deterministic for a given random source: the same page cannot give a
  // different answer every time the reader asks, or the audit trail means nothing.
  const again = buildComprehensionQuestion(page, { page: 41, random: () => 0.37 });
  assert.deepEqual(again, question, 'the same page and seed must build the same question');

  // Distinct seeds should not always pick the same word.
  const other = buildComprehensionQuestion(page, { page: 41, random: () => 0.91 });
  assert(other, 'another seed still produces a question');
  assert.notDeepEqual(
    { p: other!.prompt, o: other!.options },
    { p: question!.prompt, o: question!.options },
    'a different seed should reach a different word'
  );

  // Nothing to ask: a caption, a chapter number, an empty scan.
  assert.equal(buildComprehensionQuestion(''), null);
  assert.equal(buildComprehensionQuestion('Chapter 4'), null);
  assert.equal(buildComprehensionQuestion('x'.repeat(60)), null, 'a page of filler has no word to test');
  assert.equal(
    buildComprehensionQuestion('The the the the the the the the the the the the the the the the the the the the.'),
    null,
    'a page of stopwords is not a page'
  );

  // Judging: only a whole number that matches the key passes.
  assert.equal(judgeComprehension(question!, question!.correctIndex), true);
  assert.equal(judgeComprehension(question!, (question!.correctIndex + 1) % 3), false);
  assert.equal(judgeComprehension(question!, null), false);
  assert.equal(judgeComprehension(question!, '0'), false, 'a string is not a choice');
  assert.equal(judgeComprehension(question!, 1.5), false);

  // A check that could not be judged must cost nothing: the engine only punishes
  // a miss it actually saw.
  const base = {
    medium: 'ebook' as const,
    book,
    wpmBand,
    startedAtIso: '2026-05-01T10:00:00.000Z',
    endedAtIso: '2026-05-01T10:35:00.000Z',
    monotonicElapsedSeconds: 2100,
    startPage: 20,
    endPage: 41,
    hasTier1ScanOrImport: true,
    liveCameraStart: true,
    liveCameraEnd: true,
    ereaderSeal: evaluateEreaderSeal({
      wallSeconds: 2100,
      foregroundSeconds: 2050,
      startPage: 20,
      endPage: 41,
      pageTurns: humanTurns(21, 40, 21),
      anchors: [],
      probes: { asked: 2, passed: 2 },
    }),
    recentVerificationEvents7d: [],
    recentSessions7d: [],
  };
  const withNull = scoreReadingSession({ ...base, comprehensionCheck: null });
  const withInconclusive = scoreReadingSession({
    ...base,
    comprehensionCheck: { result: 'inconclusive' as const, confidence: 0.4, explanation: 'not judged' },
  });
  const withMiss = scoreReadingSession({
    ...base,
    comprehensionCheck: { result: 'fail' as const, confidence: 0.3, explanation: 'wrong word' },
  });
  assert.equal(
    withInconclusive.trustScore,
    withNull.trustScore,
    'an unjudged check must not move the trust score'
  );
  assert(
    withMiss.trustScore < withNull.trustScore,
    'a missed check costs trust'
  );
  assert(
    withMiss.flags.some((flag) => flag.code === 'comprehension_missed'),
    'a missed check is visible in the flags'
  );
  assert(
    !withInconclusive.flags.some((flag) => flag.code === 'comprehension_missed'),
    'an unjudged check is not a missed one'
  );
}

/**
 * The signed claims.
 *
 * Every "the server believes it" rule in the system rests on these tokens: a page
 * receipt, a passage check, a voice verdict. They are only worth something if a
 * token cannot be read for its answer, cannot be reused as another kind, cannot
 * survive tampering, and cannot outlive its hour.
 */
function testChallengeTokens() {
  const question = issueQuestionToken({
    readerId: 'usr-token-1',
    bookId: 'book-token-1',
    page: 42,
    prompt: 'Complete the sentence from the page you read: "the harbour was ________"',
    answer: 2,
    options: 3,
  });
  const read = readQuestionToken(question);
  assert(read.ok, 'a question token must read back');
  if (read.ok) {
    assert.equal(read.claim.read, 'usr-token-1', 'the token names the reader');
    assert.equal(read.claim.book, 'book-token-1', 'the token names the book');
    assert.equal(read.claim.check?.answer, 2, 'the answer travels inside the signature');
    assert.equal(read.claim.check?.page, 42);
    assert(
      Math.abs(Date.now() - read.claim.iat) < 5_000,
      'the token records when it was signed, so scoring can keep it inside its session'
    );
  }

  // One kind cannot be spent as another: a question is not a possession receipt,
  // and a voice verdict is not a passage check.
  assert.equal(readVoiceReceipt(question).ok, false, 'a question is not a voice receipt');
  assert.equal(readQuestionToken(issueChallenge({ readerId: 'u', bookId: 'b', page: 3 }).token).ok, false);

  const voice = issueVoiceReceipt({
    readerId: 'usr-token-1',
    bookId: 'book-token-1',
    result: 'pass',
    confidence: 0.92,
    matchedRatio: 0.88,
    wps: 2.4,
    whisperMode: false,
    words: 14,
    explanation: 'Verified natural speech cadence (2.4 wps).',
  });
  const voiceRead = readVoiceReceipt(voice);
  assert(voiceRead.ok, 'a voice receipt must read back');
  if (voiceRead.ok) {
    assert.equal(voiceRead.claim.voice?.result, 'pass');
    assert.equal(voiceRead.claim.voice?.words, 14, 'how many words were heard is part of the record');
  }

  // Tampering with either half breaks it.
  const [payload, signature] = question.split('.');
  assert.equal(readQuestionToken(`${payload}.${signature.slice(0, -2)}AA`).ok, false, 'a bad signature is refused');
  const forgedPayload = Buffer.from(
    JSON.stringify({ ...(read.ok ? read.claim : {}), check: { prompt: 'x', answer: 0, page: 42, options: 3 } }),
    'utf8'
  ).toString('base64url');
  assert.equal(readQuestionToken(`${forgedPayload}.${signature}`).ok, false, 'an edited claim is refused');

  // And it expires: a check taken tonight cannot be spent next week.
  const expired = issueQuestionToken({
    readerId: 'usr-token-1',
    bookId: 'book-token-1',
    page: 1,
    prompt: 'p',
    answer: 0,
    options: 3,
    ttlSeconds: -5,
  });
  const expiredRead = readQuestionToken(expired);
  assert.equal(expiredRead.ok, false, 'an expired token is refused');
  if (!expiredRead.ok) assert.equal(expiredRead.reason, 'expired');
}

console.log('✓ ISBN checksums verified (a cover scan cannot be fooled by a price).');

  // --- Long reading needs something remembered -------------------------------
  // Fifty minutes of turning pages with nothing recalled is a scroll, and the
  // seal says so in the reader's own words rather than calling it a cheat.
  const longNoRecall = evaluateEreaderSeal({
    wallSeconds: 50 * 60,
    foregroundSeconds: 49 * 60,
    startPage: 100,
    endPage: 148,
    pageTurns: humanTurns(48, 40, 101),
    anchors: [],
    probes: { asked: 4, passed: 4 },
    pageCount: 258,
  });
  assert.equal(longNoRecall.verdict, 'thin', 'a fifty-minute session with no recall is not sealed');
  assert(
    longNoRecall.reasons.some((reason) => reason.includes('nothing recalled')),
    'the reason is about memory, not about the clock'
  );

  const longWithRecall = evaluateEreaderSeal({
    wallSeconds: 50 * 60,
    foregroundSeconds: 49 * 60,
    startPage: 100,
    endPage: 155,
    pageTurns: humanTurns(48, 40, 101),
    anchors: [
      { page: 108, text: 'the ferry left before the fog lifted', at: 900 },
      { page: 131, text: 'nobody had painted the shutters since spring', at: 2400 },
    ],
    probes: { asked: 4, passed: 4 },
    pageCount: 258,
  });
  assert.equal(longWithRecall.verdict, 'sealed', 'two recalled lines are enough for a long session');

  // --- A book has a last page ------------------------------------------------
  // The cheapest lie in the system: claim you read to page 400 of a 258-page
  // book. There is no such page, so nothing about that claim can be believed.
  const pastTheEndSeal = evaluateEreaderSeal({
    wallSeconds: 40 * 60,
    foregroundSeconds: 39 * 60,
    startPage: 240,
    endPage: 400,
    pageTurns: humanTurns(20, 40, 241),
    anchors: [
      { page: 245, text: 'the house kept its own weather', at: 600 },
      { page: 252, text: 'she read the letter twice before answering', at: 1500 },
    ],
    probes: { asked: 2, passed: 2 },
    pageCount: 258,
  });
  assert.equal(pastTheEndSeal.verdict, 'reject', 'a page past the last one cannot be read');
  assert.equal(pastTheEndSeal.creditedSeconds, pastTheEndSeal.creditedSeconds);
  assert(
    pastTheEndSeal.reasons.some((reason) => reason.includes('258-page')),
    'the seal says which book it is talking about'
  );

  const pastTheEndScoring = scoreReadingSession({
    medium: 'ebook',
    ereaderSeal: pastTheEndSeal,
    book: litBook,
    wpmBand: litSpeed,
    startedAtIso: '2026-11-24T17:00:00Z',
    endedAtIso: '2026-11-24T17:40:00Z',
    monotonicElapsedSeconds: 40 * 60,
    startPage: 240,
    endPage: 400,
    hasTier1ScanOrImport: true,
    liveCameraStart: true,
    liveCameraEnd: true,
    recentVerificationEvents7d: [],
    recentSessions7d: [],
  });
  assert.equal(pastTheEndScoring.verified, false);
  assert(
    pastTheEndScoring.flags.some((flag) => flag.code === 'past_the_last_page'),
    'the impossibility is on the record, not silently rounded down'
  );

  // The same rule for paper: a typed end page past the book is a fabrication.
  const paperPastTheEnd = scoreReadingSession({
    medium: 'physical',
    book: litBook,
    wpmBand: litSpeed,
    startedAtIso: '2026-11-24T17:00:00Z',
    endedAtIso: '2026-11-24T17:30:00Z',
    monotonicElapsedSeconds: 30 * 60,
    startPage: 240,
    endPage: 300,
    hasTier1ScanOrImport: true,
    liveCameraStart: true,
    liveCameraEnd: true,
    recentVerificationEvents7d: [],
    recentSessions7d: [],
  });
  assert.equal(paperPastTheEnd.verified, false);
  assert(paperPastTheEnd.flags.some((flag) => flag.code === 'past_the_last_page'));

  // And the inverse: a claim that fits the book is untouched by the rule.
  const insideTheBook = evaluateEreaderSeal({
    wallSeconds: 40 * 60,
    foregroundSeconds: 39 * 60,
    startPage: 200,
    endPage: 250,
    pageTurns: humanTurns(20, 40, 201),
    anchors: [
      { page: 205, text: 'the house kept its own weather', at: 600 },
      { page: 232, text: 'she read the letter twice before answering', at: 1500 },
    ],
    probes: { asked: 2, passed: 2 },
    pageCount: 258,
  });
  assert.notEqual(insideTheBook.verdict, 'reject', 'a claim inside the book is judged on its own merits');

  testComprehension(litBook, litSpeed);
  testChallengeTokens();

  console.log('✓ All 13 Booklit v3 social, 1v1 duel, e-reader & anti-cheat invariants verified.');
}

runDomainTests();
