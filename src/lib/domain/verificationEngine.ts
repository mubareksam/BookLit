import {
  Book,
  ReadingMedium,
  ReadingSession,
  SessionFlag,
  VerificationEvent,
  VerificationResult,
  VerificationTier,
} from '../types';
import { GenreSpeedEstimate, predictPageSpanMinutes } from './speedModel';
import { computeSignatureDistance } from './ocrService';
import { toTrustScale } from './trust';

export interface SpeechVerificationEvaluation {
  result: VerificationResult;
  confidence: number;
  matchedRatio: number;
  wordsPerSecond: number;
  pauseFluencyScore: number;
  whisperMode: boolean;
  explanation: string;
}

export interface SessionScoringInput {
  medium: ReadingMedium;
  book: Book;
  wpmBand: GenreSpeedEstimate;
  startedAtIso: string;
  endedAtIso: string;
  monotonicElapsedSeconds?: number;
  startPage: number;
  endPage: number;
  wordsPerPageObserved?: number;
  startScanConfidence?: number;
  endScanConfidence?: number;
  hasTier1ScanOrImport: boolean;
  liveCameraStart?: boolean;
  liveCameraEnd?: boolean;
  startFrameSignature?: string | null;
  endFrameSignature?: string | null;
  strictChallengeMode?: boolean;
  /** E-Reader / Kindle path: page scans are impossible, so Booklit verifies paced
   *  progress checkpoints + voice presence instead of an OCR page scan. */
  ereaderCheckpointVerified?: boolean;
  ereaderStartPercent?: number;
  ereaderEndPercent?: number;
  ereaderAttentionChecks?: number;
  ereaderAttentionChecksPassed?: number;
  backgroundSeconds?: number;
  focusTransitions?: number;
  voiceCheck?: {
    result: VerificationResult;
    confidence: number;
    matchedRatio: number;
    wps: number;
    whisperMode: boolean;
    rmsVoiceDetected?: boolean;
    explanation: string;
  } | null;
  comprehensionCheck?: {
    result: VerificationResult;
    confidence: number;
    explanation: string;
  } | null;
  /**
   * What the camera actually proved, evaluated by the shared scan rules
   * (`scanEvidence.ts`). Absent means "this client cannot measure it" — which
   * earns no credit and no penalty, the same way everywhere.
   */
  scanEvidence?: {
    start?: { verdict: ScanVerdictKind; textMatchRatio: number | null; geometryScore: number | null; flatScreenSuspected: boolean } | null;
    end?: { verdict: ScanVerdictKind; textMatchRatio: number | null; geometryScore: number | null; flatScreenSuspected: boolean } | null;
    /** A possession challenge: an earlier page, from a transcript this reader made. */
    challenge?: { attempted: boolean; passed: boolean; page?: number } | null;
    /** Partial evidence waiting on a human: neither credited nor discarded. */
    underReview?: boolean;
  } | null;
  /** Digital reading: pages actually seen, chunks actually dwelt in, aggregate pace. */
  digital?: {
    visiblePageRatio?: number | null;
    eligiblePages?: number | null;
    chunkDwellSatisfied?: boolean | null;
    comprehensionProbes?: { asked: number; passed: number } | null;
    /** Median WPM of other readers of this book, when there are enough of them. */
    aggregateWpm?: number | null;
  } | null;
  /**
   * The E-Reader Seal (`ereaderSeal.ts`): foreground time, page turns and recall
   * anchors. Absent for paper sessions, and for clients too old to send it.
   */
  ereaderSeal?: {
    verdict: 'sealed' | 'thin' | 'reject';
    creditedSeconds: number;
    coverage: number;
    turns: number;
    claimedPages: number;
    medianDwellSeconds: number;
    impossibleTurns: number;
    repeatedAnchors: number;
    longestGapSeconds: number;
    /** Even-spacing of the turns: a manufactured cadence reads at a metronome. */
    cadenceCv?: number;
    metronomic?: boolean;
    /** Hashed recall lines, so a line reused in a later session can be spotted. */
    anchorFingerprints?: string[];
    reasons: string[];
  } | null;
  recentVerificationEvents7d: VerificationEvent[];
  recentSessions7d: ReadingSession[];
  /** The row being scored, when it already exists — never overlap itself. */
  sessionId?: string | null;
}

/**
 * Two verified sessions for the same reader may share a few minutes: a phone
 * clock and a laptop clock drift, and so does the second a session stops. Beyond
 * this, they are two devices logging at once.
 */
export const DOUBLE_BOOKED_OVERLAP_MS = 5 * 60_000;

export interface SessionScoringOutput {
  /** Honest Rate on the 0–1000 scale. */
  trustScore: number;
  trustScale: number;
  verified: boolean;
  challengeEligible: boolean;
  creditMultiplier: 1 | 0.5 | 0;
  verificationTier: VerificationTier;
  predictedMinutes: number;
  actualMinutes: number;
  wpmObserved: number;
  flags: SessionFlag[];
  strikeIssued: boolean;
  independentAdverseSignals: string[];
  shouldEscalateNextSession: boolean;
  summaryMessage: string;
}

export type ScanVerdictKind = 'pass' | 'partial' | 'reject';

export function normalizeTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
}

export function evaluateSpeechPassage(params: {
  expectedText: string;
  transcribedText: string;
  durationSeconds: number;
  whisperMode?: boolean;
  pauseCount?: number;
  anySentenceFallback?: boolean;
}): SpeechVerificationEvaluation {
  const duration = Math.max(1.5, Math.min(12, params.durationSeconds));
  const whisperMode = Boolean(params.whisperMode);
  const spokenTokens = normalizeTokens(params.transcribedText);
  const expectedTokens = normalizeTokens(params.expectedText);

  const wps = Math.round((spokenTokens.length / duration) * 100) / 100;
  const minWps = whisperMode ? 0.9 : 1.15;
  const maxWps = 4.4;
  const ratePlausible = wps >= minWps && wps <= maxWps;

  const expectedPauses = Math.max(1, Math.round(duration / 3.2));
  const observedPauses = params.pauseCount ?? expectedPauses;
  const pauseDelta = Math.abs(observedPauses - expectedPauses);
  const pauseFluencyScore = Math.max(0.35, Math.min(1, 1 - pauseDelta * 0.14));

  if (params.anySentenceFallback || expectedTokens.length === 0) {
    const uniqueRatio =
      spokenTokens.length > 0 ? new Set(spokenTokens).size / spokenTokens.length : 0;
    const passesOpenRead = spokenTokens.length >= 7 && ratePlausible && uniqueRatio >= 0.55;

    if (passesOpenRead) {
      return {
        result: 'pass',
        confidence: Math.round(Math.min(0.94, 0.72 + pauseFluencyScore * 0.2) * 100) / 100,
        matchedRatio: 1,
        wordsPerSecond: wps,
        pauseFluencyScore,
        whisperMode,
        explanation: `Verified natural speech cadence (${wps} wps).`,
      };
    }

    return {
      result: spokenTokens.length >= 4 ? 'inconclusive' : 'fail',
      confidence: 0.42,
      matchedRatio: 0,
      wordsPerSecond: wps,
      pauseFluencyScore,
      whisperMode,
      explanation:
        spokenTokens.length < 4
          ? 'Clip was too short. Read one full sentence aloud for 5–8 seconds.'
          : `Speech cadence (${wps} wps) fell outside natural reading bounds.`,
    };
  }

  const candidateWindowLen = Math.max(spokenTokens.length + 8, 18);
  let bestMatchedRatio = 0;

  if (spokenTokens.length > 0) {
    const maxStart = Math.max(1, expectedTokens.length - Math.min(expectedTokens.length, 8));
    for (let start = 0; start < maxStart; start++) {
      const slice = expectedTokens.slice(start, start + candidateWindowLen);
      const sliceBag = new Map<string, number>();
      for (const tok of slice) {
        sliceBag.set(tok, (sliceBag.get(tok) ?? 0) + 1);
      }
      let hits = 0;
      for (const sTok of spokenTokens) {
        const count = sliceBag.get(sTok) ?? 0;
        if (count > 0) {
          hits++;
          sliceBag.set(sTok, count - 1);
        }
      }
      const denom = Math.max(6, Math.min(spokenTokens.length, slice.length));
      const ratio = hits / denom;
      if (ratio > bestMatchedRatio) bestMatchedRatio = ratio;
    }
  }

  const matchedRatio = Math.round(bestMatchedRatio * 100) / 100;
  const requiredRatio = whisperMode ? 0.46 : 0.6;
  const fluencyOk = whisperMode ? pauseFluencyScore >= 0.6 && ratePlausible : ratePlausible;

  if (matchedRatio >= requiredRatio && fluencyOk && spokenTokens.length >= 5) {
    const rawConf = 0.62 + matchedRatio * 0.28 + pauseFluencyScore * 0.1;
    return {
      result: 'pass',
      confidence: Math.round(Math.min(0.99, rawConf) * 100) / 100,
      matchedRatio,
      wordsPerSecond: wps,
      pauseFluencyScore,
      whisperMode,
      explanation: `Matched ${Math.round(matchedRatio * 100)}% of passage words at ${wps} wps.`,
    };
  }

  if (matchedRatio >= requiredRatio * 0.65 || (matchedRatio >= requiredRatio && !fluencyOk)) {
    return {
      result: 'inconclusive',
      confidence: 0.48,
      matchedRatio,
      wordsPerSecond: wps,
      pauseFluencyScore,
      whisperMode,
      explanation: `Partial match (${Math.round(matchedRatio * 100)}%). Marked inconclusive—no strike issued.`,
    };
  }

  return {
    result: 'fail',
    confidence: 0.25,
    matchedRatio,
    wordsPerSecond: wps,
    pauseFluencyScore,
    whisperMode,
    explanation: `Only ${Math.round(matchedRatio * 100)}% of spoken words matched the passage.`,
  };
}

export function computeRandomVoiceCheckProbability(params: {
  rollingTrustScore: number;
  hasRecentPaceVariance: boolean;
  activeStrikeCount: number;
}): number {
  let prob = 0.2;
  if (params.rollingTrustScore >= 88) prob = 0.16;
  else if (params.rollingTrustScore >= 72) prob = 0.3;
  else if (params.rollingTrustScore >= 55) prob = 0.5;
  else prob = 0.75;

  if (params.hasRecentPaceVariance) prob = Math.min(0.85, prob + 0.22);
  if (params.activeStrikeCount > 0) prob = Math.min(0.88, prob + 0.15);
  return Math.round(prob * 100) / 100;
}

export function scoreReadingSession(input: SessionScoringInput): SessionScoringOutput {
  const flags: SessionFlag[] = [];
  const independentAdverseSignals: string[] = [];

  const startMs = new Date(input.startedAtIso).getTime();
  const endMs = new Date(input.endedAtIso).getTime();
  const wallMinutes = Math.max(0.25, (endMs - startMs) / 60000);

  // An e-book session is credited by the seal, never by the wall clock: time with
  // the app behind another window, or with a page that was never turned, is not
  // reading. Paper sessions have no seal and keep their measured minutes.
  const seal = input.ereaderSeal ?? null;
  const sealCreditedMinutes = seal ? Math.max(0, seal.creditedSeconds / 60) : 0;

  // A session cannot credit more reading than its own timestamps span. The seal
  // measures time between turns on the client's clock; the start and end the
  // client also sends are the only bound on that clock, so honour it. A minute of
  // slack absorbs rounding and the second between "stop" and the last turn.
  const sealOverclaimMinutes =
    seal && seal.verdict !== 'reject' ? Math.max(0, sealCreditedMinutes - (wallMinutes + 1)) : 0;
  const creditedMinutes =
    seal && seal.verdict !== 'reject'
      ? Math.min(sealCreditedMinutes, wallMinutes)
      : seal
        ? 0
        : wallMinutes;
  const actualMinutes = Math.round(Math.max(0, creditedMinutes) * 100) / 100;

  let pagesRead = Math.max(0, input.endPage - input.startPage);

  // E-Readers usually expose a percentage, not page numbers. When a reader logs
  // progress as "% read" only, convert that delta into a page equivalent so the
  // session can still be verified and paced against their speed model.
  if (
    pagesRead <= 0 &&
    input.ereaderCheckpointVerified &&
    (input.ereaderEndPercent ?? 0) > (input.ereaderStartPercent ?? 0)
  ) {
    const pctDelta = (input.ereaderEndPercent ?? 0) - (input.ereaderStartPercent ?? 0);
    pagesRead = Math.max(1, Math.round((input.book.page_count * pctDelta) / 100));
  }

  // Most e-readers report a position or a percentage and never move a page
  // number, so a reader could hold a perfect seal — pages turned, in front, at a
  // human pace — and still be unverifiable, because "pages read" had not moved.
  // The turns are the pages: each one is a page turned in the app, which is
  // exactly what the seal counted.
  if (seal && seal.verdict !== 'reject' && seal.turns > 0) {
    pagesRead = Math.max(pagesRead, seal.turns);
  }

  const defaultWordsPerPage =
    input.book.page_count > 0 ? input.book.word_count_estimate / input.book.page_count : 280;
  const wordsPerPage =
    input.wordsPerPageObserved && input.wordsPerPageObserved > 30
      ? input.wordsPerPageObserved
      : defaultWordsPerPage;

  const spanPrediction = predictPageSpanMinutes({
    pagesRead: Math.max(1, pagesRead),
    wordsPerPage,
    wpmBand: input.wpmBand,
  });

  const wpmObserved =
    pagesRead > 0 && actualMinutes > 0
      ? Math.round((pagesRead * wordsPerPage) / Math.max(0.25, actualMinutes))
      : 0;

  // What the e-reader session proved. A claim of "e-reader" earns nothing on its
  // own; a held seal is the only thing that does.
  const ereaderSealHeld = Boolean(seal && seal.verdict === 'sealed');
  const ereaderSeal = Boolean(input.ereaderCheckpointVerified);
  const baseTrustScore = input.hasTier1ScanOrImport ? 86 : ereaderSealHeld ? 80 : 74;

  let trustScore = baseTrustScore;
  // Being *called* an e-reader session is worth nothing on its own; the seal
  // below is what promotes a session.
  let verificationTier: VerificationTier = input.hasTier1ScanOrImport ? 'passive' : 'none';
  let shouldEscalateNextSession = false;
  let clockAnomaly = false;
  let duplicateFrameDetected = false;

  // --- Reading two books at once is not a reading habit ---------------------
  // A person reads one session at a time. Two *verified* sessions from the same
  // reader that overlap by more than a few minutes are two devices running two
  // clocks — the arithmetic of a cheat, not a hobby. Five minutes of slack
  // absorbs clock drift between a phone and a laptop; longer than that is not
  // drift.
  const overlaps = input.recentSessions7d.filter((other) => {
    if (!other.verified || other.strike_issued) return false;
    if (input.sessionId && other.id === input.sessionId) return false;
    const otherStart = Date.parse(other.started_at);
    const otherEnd = Date.parse(other.ended_at);
    if (!Number.isFinite(otherStart) || !Number.isFinite(otherEnd)) return false;
    const overlapMs = Math.min(endMs, otherEnd) - Math.max(startMs, otherStart);
    return overlapMs >= DOUBLE_BOOKED_OVERLAP_MS;
  });
  const doubleBooked = overlaps.length > 0;
  if (doubleBooked) {
    trustScore -= 30;
    independentAdverseSignals.push('double_booked');
    flags.push({
      code: 'double_booked',
      severity: 'escalated',
      label: 'Two Sessions at Once',
      explanation: `Another verified session (${overlaps[0].started_at.slice(0, 16).replace('T', ' ')}) was running for part of this one. One reader cannot read two books in two places.`,
      cureHint: 'Log one session at a time. If a second device was open, close it before you start reading.',
    });
  }

  // --- The same recall line cannot come back ---------------------------------
  // Anchors are stored as short fingerprints, never as the sentence. A line that
  // has already been used as a checkpoint in two earlier sessions is not recall:
  // it is a canned answer held in a notes app.
  const recycledAnchors = (seal?.anchorFingerprints ?? []).filter(
    (print) =>
      input.recentSessions7d.filter((other) =>
        (other.ereader_anchors ?? []).includes(print)
      ).length >= 2
  );
  if (recycledAnchors.length > 0) {
    trustScore -= 24;
    independentAdverseSignals.push('recycled_anchor');
    flags.push({
      code: 'recycled_anchor',
      severity: 'escalated',
      label: 'Recall Line Reused',
      explanation:
        'A line typed as a checkpoint tonight has already been used as a checkpoint twice before. Recall is remembering the page you are on, not the one you used last week.',
      cureHint: 'Type a line from the page in front of you, not one you have used in another session.',
    });
  }

  // A claim past the last page. Paper and e-reader alike: a book has an end, and
  // a session that says it read beyond it has invented pages. It cannot verify,
  // and the pages it claims are not credited.
  const readPastTheEnd =
    input.book.page_count > 0 && Math.round(input.endPage) > input.book.page_count;
  if (readPastTheEnd) {
    trustScore -= 30;
    independentAdverseSignals.push('past_the_last_page');
    flags.push({
      code: 'past_the_last_page',
      severity: 'escalated',
      label: 'Past the Last Page',
      explanation: `This session ends on page ${Math.round(input.endPage)} of a ${input.book.page_count}-page book. There is no such page to have read.`,
      cureHint: 'Check the page number you entered — and check the book, if the edition changed.',
    });
  }

  // The seal credited more time than the session lasted: two of the client's own
  // numbers contradict each other, and the smaller one is the honest ceiling.
  if (sealOverclaimMinutes > 0) {
    clockAnomaly = true;
    trustScore -= 34;
    independentAdverseSignals.push('clock_anomaly');
    flags.push({
      code: 'clock_anomaly',
      severity: 'escalated',
      label: 'Clock Tampering Detected',
      explanation: `The seal credited ${sealCreditedMinutes.toFixed(1)}m of reading inside a session that lasted ${wallMinutes.toFixed(1)}m.`,
      cureHint: 'Keep automatic system time enabled during live sessions.',
    });
  }

  // --- TIER 0: Passive Anti-Cheat Signals ---
  const speedCeilingTrigger = Math.min(
    input.wpmBand.personal95thWpm * 2,
    input.wpmBand.genreCeilingWpm * 2
  );
  if (actualMinutes >= 0.5 && pagesRead >= 2 && wpmObserved > speedCeilingTrigger) {
    trustScore -= 38;
    independentAdverseSignals.push('implausible_speed');
    flags.push({
      code: 'implausible_speed',
      severity: 'escalated',
      label: 'Implausible Pace',
      explanation: `${wpmObserved} WPM exceeds >2× your ${input.wpmBand.personal95thWpm} WPM ceiling.`,
      cureHint: 'Scan accurate start/end pages or complete a ≥10m verified Cure Session.',
    });
  }

  if (typeof input.monotonicElapsedSeconds === 'number' && input.monotonicElapsedSeconds > 0) {
    const monoMinutes = input.monotonicElapsedSeconds / 60;
    // An e-book's credited minutes come from the seal, not from the timer, so
    // they are meant to diverge from the monotonic clock.
    if (!seal && Math.abs(actualMinutes - monoMinutes) > 2.5) {
      clockAnomaly = true;
      trustScore -= 34;
      independentAdverseSignals.push('clock_anomaly');
      flags.push({
        code: 'clock_anomaly',
        severity: 'escalated',
        label: 'Clock Tampering Detected',
        explanation: `Device clock (${actualMinutes.toFixed(1)}m) diverged from live monotonic timer (${monoMinutes.toFixed(1)}m).`,
        cureHint: 'Keep automatic system time enabled during live sessions.',
      });
    }
  }

  // Anti-cheat duplicate scan frame check (prevent scanning identical page for both start & end)
  if (
    pagesRead >= 1 &&
    input.startFrameSignature &&
    input.endFrameSignature &&
    computeSignatureDistance(input.startFrameSignature, input.endFrameSignature) <= 3
  ) {
    duplicateFrameDetected = true;
    trustScore -= 36;
    independentAdverseSignals.push('duplicate_scan_frame');
    flags.push({
      code: 'duplicate_scan_frame',
      severity: 'escalated',
      label: 'Identical Start & End Page Frame',
      explanation: 'Start and end camera scans appear to capture the exact same page.',
      cureHint: 'Scan the opening page at start and the new page reached at session end.',
    });
  }

  const bgSeconds = input.backgroundSeconds ?? 0;
  const focusSwitches = input.focusTransitions ?? 0;
  if (focusSwitches >= 14 && bgSeconds > actualMinutes * 60 * 0.75) {
    trustScore -= 5;
    flags.push({
      code: 'excessive_background_soft',
      severity: 'info',
      label: 'Frequent App Switching',
      explanation: `${focusSwitches} rapid app switches logged (soft note only).`,
      cureHint: 'Lock your screen while reading physical books to stay focused.',
    });
  }

  // --- E-READER PATH: Paced Progress Checkpoints (no OCR page scan possible on e-ink) ---
  if (ereaderSeal) {
    const startPct = Math.max(0, Math.min(100, input.ereaderStartPercent ?? 0));
    const endPct = Math.max(0, Math.min(100, input.ereaderEndPercent ?? 0));
    const progressed = endPct > startPct;

    if (!progressed && pagesRead <= 0) {
      trustScore -= 26;
      independentAdverseSignals.push('ereader_no_progress');
      flags.push({
        code: 'ereader_no_progress',
        severity: 'escalated',
        label: 'No E-Reader Progress',
        explanation: 'End position never advanced past your start position.',
        cureHint: 'Record the reading percentage shown on your e-reader at start and at end.',
      });
    }

    const attentionChecks = input.ereaderAttentionChecks ?? 0;
    const attentionPassed = input.ereaderAttentionChecksPassed ?? attentionChecks;
    if (attentionChecks > 0 && attentionPassed < attentionChecks) {
      trustScore -= 14;
      flags.push({
        code: 'ereader_attention_missed',
        severity: 'soft',
        label: 'Missed E-Reader Presence Check',
        explanation: `${attentionChecks - attentionPassed} of ${attentionChecks} mid-session presence taps were missed.`,
        cureHint: 'Tap the presence prompt that appears while you read on your e-reader.',
      });
    } else if (attentionChecks > 0) {
      trustScore += 5;
    }
  }

  // --- TIER 1: Live Scan Boundary Tolerance (±35%) ---
  if (input.hasTier1ScanOrImport && pagesRead > 0) {
    verificationTier = 'active';
    const withinTolerance =
      actualMinutes >= spanPrediction.toleranceLowMinutes &&
      actualMinutes <= spanPrediction.toleranceHighMinutes;

    if (withinTolerance && !duplicateFrameDetected) {
      trustScore += 8;
    } else if (!independentAdverseSignals.includes('implausible_speed')) {
      trustScore -= 10;
      shouldEscalateNextSession = true;
      flags.push({
        code: 'pace_variance',
        severity: 'soft',
        label: 'Outside ±35% Expected Window',
        explanation: `${pagesRead}p in ${actualMinutes.toFixed(1)}m vs expected ${spanPrediction.toleranceLowMinutes.toFixed(1)}–${spanPrediction.toleranceHighMinutes.toFixed(1)}m.`,
        cureHint: 'Counts normally; a short voice check may trigger on your next session.',
      });
    }
  }

  // --- TIER 2: Live Voice Verification & Comprehension ---
  if (input.voiceCheck) {
    verificationTier = 'active';
    if (input.voiceCheck.rmsVoiceDetected === false) {
      trustScore -= 28;
      independentAdverseSignals.push('silent_audio_rejected');
      flags.push({
        code: 'silent_audio_rejected',
        severity: 'escalated',
        label: 'Silent Microphone Rejected',
        explanation: 'No human voice energy was detected on the microphone stream.',
        cureHint: 'Unmute your microphone and read the short passage aloud for 5–8s.',
      });
    } else if (input.voiceCheck.result === 'pass') {
      trustScore += 12;
    } else if (input.voiceCheck.result === 'inconclusive') {
      const priorVoiceIssues = input.recentVerificationEvents7d.filter(
        (ev) => ev.type === 'voice_check' && (ev.result === 'inconclusive' || ev.result === 'fail')
      ).length;

      if (priorVoiceIssues >= 1) {
        trustScore -= 24;
        independentAdverseSignals.push('repeated_voice_inconclusive');
      } else {
        trustScore -= 9;
      }

      flags.push({
        code: 'voice_inconclusive',
        severity: priorVoiceIssues >= 1 ? 'escalated' : 'soft',
        label:
          priorVoiceIssues >= 1
            ? 'Repeated Inconclusive Voice Check'
            : 'Inconclusive Voice Check (No Strike)',
        explanation: input.voiceCheck.explanation,
        cureHint: 'Toggle Whisper Mode in quiet rooms or complete a 10m Cure Session.',
      });
    } else {
      const priorVoiceIssues = input.recentVerificationEvents7d.filter(
        (ev) => ev.type === 'voice_check' && (ev.result === 'fail' || ev.result === 'inconclusive')
      ).length;

      if (priorVoiceIssues >= 1) {
        trustScore -= 32;
        independentAdverseSignals.push('voice_failed');
        independentAdverseSignals.push('repeated_voice_window');
      } else {
        trustScore -= 22;
        independentAdverseSignals.push('voice_failed');
      }

      flags.push({
        code: 'voice_failed',
        severity:
          priorVoiceIssues >= 1 || independentAdverseSignals.length >= 2 ? 'escalated' : 'soft',
        label:
          priorVoiceIssues === 0 && independentAdverseSignals.length < 2
            ? 'Voice Check Mismatch (1st Warning)'
            : 'Voice Check Failed',
        explanation: input.voiceCheck.explanation,
        cureHint: 'Isolated failures never strike. Read from your active page range for 6–8s.',
      });
    }
  }

  // --- SCAN EVIDENCE: what the photograph proved ----------------------------
  // The camera is the foundation of a physical-book session, so its evidence is
  // weighed before the session-level checks: a screenshot fails here no matter
  // how convincing the rest of the session looks.
  const scan = input.scanEvidence ?? null;
  const rejectedScan =
    scan?.start?.verdict === 'reject' || scan?.end?.verdict === 'reject' ? true : false;
  const flatScreen =
    Boolean(scan?.start?.flatScreenSuspected) || Boolean(scan?.end?.flatScreenSuspected);
  const mixedText =
    (scan?.start?.textMatchRatio !== null &&
      scan?.start?.textMatchRatio !== undefined &&
      scan.start.textMatchRatio <= 0.08) ||
    (scan?.end?.textMatchRatio !== null &&
      scan?.end?.textMatchRatio !== undefined &&
      scan.end.textMatchRatio <= 0.08);
  const flatPaper =
    scan?.start !== null &&
    scan?.start !== undefined &&
    scan?.end !== null &&
    scan?.end !== undefined &&
    scan.start.verdict === 'pass' &&
    scan.end.verdict === 'pass';

  if (flatScreen) {
    trustScore -= 40;
    independentAdverseSignals.push('flat_screen_scan');
    flags.push({
      code: 'scan_flat_screen',
      severity: 'escalated',
      label: 'Page Looked Like a Screen',
      explanation:
        'The scan had no gutter curve and perfectly sharp edges — the geometry of a monitor, not an open book.',
      cureHint: 'Photograph the open book itself, both pages in frame, with the spine visible.',
    });
  } else if (rejectedScan || mixedText) {
    trustScore -= 30;
    independentAdverseSignals.push('scan_text_mismatch');
    flags.push({
      code: 'scan_text_mismatch',
      severity: 'escalated',
      label: 'Page Did Not Match the Book',
      explanation:
        'The words recovered from the page do not match this page of this book, or the page number was wrong.',
      cureHint: 'Scan the page you are on, with the number visible at the edge of the frame.',
    });
  } else if (flatPaper) {
    trustScore += 7;
    verificationTier = 'active';
  }

  if (seal && seal.verdict === 'sealed') {
    trustScore += 5;
    verificationTier = 'active';
  }

  if (scan?.challenge?.attempted) {
    if (scan.challenge.passed) {
      trustScore += 5;
    } else {
      trustScore -= 34;
      independentAdverseSignals.push('scan_challenge_failed');
      flags.push({
        code: 'scan_challenge_failed',
        severity: 'escalated',
        label: 'Possession Challenge Failed',
        explanation:
          'Booklit asked for an earlier page from this book and could not match it to the page you read before.',
        cureHint: 'Keep the physical book with you for the whole session, not just the current page.',
      });
    }
  }

  if (scan?.underReview) {
    flags.push({
      code: 'scan_under_review',
      severity: 'soft',
      label: 'Scan Needs a Human Look',
      explanation:
        'Some of the evidence was inconclusive. It has been queued for review; nothing was thrown away.',
      cureHint: 'Retake the scan with both pages lit evenly and the spine visible.',
    });
  }

  // --- DIGITAL READING: only pages the reader actually saw -------------------
  const digital = input.digital ?? null;
  if (digital) {
    const ratio = digital.visiblePageRatio;
    if (typeof ratio === 'number' && (digital.eligiblePages ?? 0) >= 3) {
      if (ratio < 0.6) {
        trustScore -= 18;
        flags.push({
          code: 'low_visibility',
          severity: 'soft',
          label: 'Pages Were Not on Screen',
          explanation: `Only ${Math.round(ratio * 100)}% of the pages in this session were actually displayed. A reading session counts from the pages you saw.`,
          cureHint: 'Keep the reader in the foreground; Booklit counts only visible pages.',
        });
      } else if (ratio >= 0.9) {
        trustScore += 3;
      }
    }

    if (digital.chunkDwellSatisfied === false) {
      trustScore -= 12;
      flags.push({
        code: 'chunk_skipped',
        severity: 'soft',
        label: 'Chunks Skipped',
        explanation:
          'Part of the text was scrolled past faster than reading allows, so it was not counted as progress.',
        cureHint: 'Read in the chunks the reader offers; 10 minutes each is a real chapter of progress.',
      });
    }

    const probes = digital.comprehensionProbes;
    if (probes && probes.asked >= 2) {
      const hitRate = probes.passed / probes.asked;
      if (hitRate < 0.5) {
        trustScore -= 14;
        independentAdverseSignals.push('comprehension_probe_low');
        flags.push({
          code: 'comprehension_missed',
          severity: 'soft',
          label: 'Comprehension Probes Missed',
          explanation: `${probes.passed} of ${probes.asked} passage checks were answered correctly.`,
          cureHint: 'Slow down slightly; probes ask what just happened, not trivia.',
        });
      } else if (hitRate >= 0.8) {
        trustScore += 4;
      }
    }

    const aggregate = digital.aggregateWpm;
    if (typeof aggregate === 'number' && aggregate > 40 && wpmObserved > 0) {
      if (wpmObserved > aggregate * 2.2) {
        trustScore -= 16;
        independentAdverseSignals.push('speed_vs_aggregate');
        flags.push({
          code: 'speed_vs_aggregate',
          severity: 'soft',
          label: 'Faster Than Every Reader of This Book',
          explanation: `${wpmObserved} WPM is more than twice the ${Math.round(aggregate)} WPM median of other Booklit readers on this book.`,
          cureHint: 'Pace credit is measured against real readers, not a fixed speed.',
        });
      }
    }
  }

  // --- The E-Reader Seal: pages turned, not minutes claimed ----------------
  if (seal) {
    if (seal.verdict === 'reject') {
      trustScore -= 30;
      independentAdverseSignals.push('ereader_unsealed');
      flags.push({
        code: 'ereader_unsealed',
        severity: 'escalated',
        label: 'E-Reader Session Was Not Sealed',
        explanation:
          seal.reasons[0] ??
          'No pages were turned while the app was in front, so no reading time was credited.',
        cureHint: 'Keep Booklit in front while you read, and turn the page in the app as you go.',
      });
    } else if (seal.verdict === 'thin') {
      trustScore -= 12;
      flags.push({
        code: 'ereader_thin_seal',
        severity: 'soft',
        label: 'E-Reader Session Only Partly Proved',
        explanation:
          seal.reasons[0] ??
          'Some of the session could not be tied to pages you turned.',
        cureHint: 'Turn each page in the app and keep it in front; the whole session counts then.',
      });
    }

    if (seal.turns > 0 && seal.claimedPages > 0 && seal.turns < seal.claimedPages * 0.6) {
      flags.push({
        code: 'ereader_pages_unproven',
        severity: 'soft',
        label: 'Pages Claimed Without Turns',
        explanation: `You moved ${seal.claimedPages} pages and turned ${seal.turns} in the app. Only the turned pages count.`,
        cureHint: 'Tap "Turned the page" as you read, not at the end.',
      });
    }

    if (seal.repeatedAnchors > 0) {
      trustScore -= 20;
      independentAdverseSignals.push('ereader_anchor_repeated');
      flags.push({
        code: 'ereader_anchor_repeated',
        severity: 'escalated',
        label: 'The Same Words on Different Pages',
        explanation:
          'A recall note was repeated word for word from another page, which is what a copied line looks like.',
        cureHint: 'Type the opening words of the page you actually finished.',
      });
    }

    if (seal.coverage < 0.55) {
      flags.push({
        code: 'ereader_backgrounded',
        severity: 'soft',
        label: 'Booklit Was Behind Another App',
        explanation: `Booklit was in front for ${Math.round(seal.coverage * 100)}% of the session. The rest was not counted.`,
        cureHint: 'Read with Booklit in front; the clock only runs there.',
      });
    }

    if (seal.longestGapSeconds > 15 * 60) {
      flags.push({
        code: 'ereader_stalled',
        severity: 'soft',
        label: 'Long Stretch With No Page Turn',
        explanation: `The longest stretch without a turn was ${Math.round(seal.longestGapSeconds / 60)} minutes, and is not credited.`,
        cureHint: 'Turn the page as you finish it; a page cannot be read for half an hour.',
      });
    }
  }

  if (input.comprehensionCheck) {
    if (input.comprehensionCheck.result === 'pass') {
      trustScore += 6;
    } else if (input.comprehensionCheck.result === 'inconclusive') {
      // A check that could not be set or judged is not evidence about the reader.
      // It neither adds nor subtracts: the alternative punishes people whose page
      // had too little text to ask about, which is a rule about nothing.
    } else {
      trustScore -= 12;
      independentAdverseSignals.push('comprehension_missed');
      flags.push({
        code: 'comprehension_missed',
        severity: 'soft',
        label: 'Passage Check Missed',
        explanation: input.comprehensionCheck.explanation,
        cureHint: 'Review the passage before finishing your next session.',
      });
    }
  }

  // --- TIER 3: Two-Independent-Signal Strike Gate ---
  const uniqueSignals = Array.from(new Set(independentAdverseSignals));
  const strikeIssued = uniqueSignals.length >= 2;

  if (strikeIssued) {
    verificationTier = 'escalated';
    trustScore = Math.min(trustScore, 34);
  }

  trustScore = Math.max(5, Math.min(100, Math.round(trustScore)));

  // Verified requires live scan or active check without strike — and, when the
  // scan was actually measured, evidence that it was paper rather than a screen.
  const scanDisqualified =
    flatScreen ||
    rejectedScan ||
    mixedText ||
    Boolean(scan?.challenge?.attempted && !scan.challenge.passed) ||
    Boolean(scan?.underReview);

  // An e-book session is only verifiable if the seal held: pages turned, in the
  // foreground, at a human pace. A client saying "this was an e-reader" is not
  // evidence, and neither is ticking a box.
  const verified =
    !strikeIssued &&
    !duplicateFrameDetected &&
    !clockAnomaly &&
    !doubleBooked &&
    recycledAnchors.length === 0 &&
    !scanDisqualified &&
    trustScore >= 58 &&
    pagesRead > 0 &&
    (input.hasTier1ScanOrImport || ereaderSealHeld);

  // Competitive Challenge Eligibility: strictly requires BOTH live camera scans, distinct frames, real timer, and voice check when strict mode is active
  const bothLiveScans = Boolean(input.liveCameraStart && input.liveCameraEnd);
  const liveScanBoundary = bothLiveScans || ereaderSeal;
  const voicePassedForStrict = input.strictChallengeMode
    ? Boolean(
        input.voiceCheck &&
          input.voiceCheck.result === 'pass' &&
          input.voiceCheck.rmsVoiceDetected !== false
      )
    : true;

  const challengeEligible =
    verified &&
    !doubleBooked &&
    recycledAnchors.length === 0 &&
    liveScanBoundary &&
    !duplicateFrameDetected &&
    !clockAnomaly &&
    actualMinutes >= 3 &&
    voicePassedForStrict;

  const creditMultiplier: 1 | 0.5 | 0 = strikeIssued ? 0 : trustScore >= 65 ? 1 : 0.5;

  let summaryMessage = verified
    ? 'Verified session recorded.'
    : !input.hasTier1ScanOrImport && !ereaderSeal
    ? 'Logged as unverified progress (live camera scan or e-reader checkpoint required).'
    : 'Session flagged—review signal details below.';

  if (strikeIssued) {
    summaryMessage =
      'Curable strike recorded (2 signals aligned). Complete a ≥10m verified Cure Session within 7 days to clear it.';
  }

  return {
    trustScore: toTrustScale(trustScore),
    trustScale: 1000,
    verified,
    challengeEligible,
    creditMultiplier,
    verificationTier,
    predictedMinutes: spanPrediction.predictedMinutes,
    actualMinutes,
    wpmObserved,
    flags,
    strikeIssued,
    independentAdverseSignals: uniqueSignals,
    shouldEscalateNextSession,
    summaryMessage,
  };
}

export function findCurableStrikeSession(
  newSession: Pick<ReadingSession, 'verified' | 'strike_issued' | 'actual_minutes' | 'ended_at'>,
  existingSessions: ReadingSession[]
): ReadingSession | null {
  if (!newSession.verified || newSession.strike_issued || newSession.actual_minutes < 10) {
    return null;
  }

  const nowMs = new Date(newSession.ended_at).getTime();
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;

  const activeStruck = existingSessions
    .filter((s) => {
      if (!s.strike_issued || s.cure_session_id) return false;
      const age = nowMs - new Date(s.ended_at).getTime();
      return age >= 0 && age <= sevenDaysMs;
    })
    .sort((a, b) => new Date(a.ended_at).getTime() - new Date(b.ended_at).getTime());

  return activeStruck[0] ?? null;
}
