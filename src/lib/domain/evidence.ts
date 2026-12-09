/**
 * What proved a session, in one line.
 *
 * Booklit stores the evidence beside the session — the seal's numbers, the scan's
 * verdict on the opening and closing page, the possession answer, the in-app page
 * coverage. That record is the point of the app, so the clients should quote it
 * rather than show a bare "verified" badge: a reader who wants to know why a
 * session was credited should be able to read the reason.
 *
 * Pure, and mirrored in `native/android/.../data/Models.kt`
 * (`ReadingSession.evidenceLineOf`) and `native/windows/.../Models.cs`
 * (`SessionEvidence.Line`). `scripts/verify-native-apps.ts` checks that all three
 * quote the same kinds of proof.
 */
import type { SessionEvidence } from '@/lib/types';

function pct(value: number | null | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.round(Math.max(0, Math.min(1, value)) * 100);
}

/**
 * One sentence, or null when the session carries no evidence at all (a session
 * logged before the evidence was stored, or one the app never checked).
 */
export function describeSessionEvidence(evidence: SessionEvidence | null | undefined): string | null {
  if (!evidence) return null;

  const seal = evidence.ereaderSeal;
  if (seal) {
    return `${seal.verdict} · ${seal.turns} turns · ${pct(seal.coverage)}% in front · ${seal.medianDwellSeconds}s a page`;
  }

  const scan = evidence.scan;
  if (scan) {
    if (scan.challenge?.attempted) {
      const where = scan.challenge.page && scan.challenge.page > 0 ? `p.${scan.challenge.page}` : 'an earlier page';
      return `possession ${scan.challenge.passed ? 'answered' : 'missed'} · ${where}`;
    }
    const page = scan.start ?? scan.end;
    if (page) {
      const matched = pct(page.textMatchRatio);
      return matched > 0
        ? `scan ${page.verdict} · ${matched}% of the words matched`
        : `scan ${page.verdict}`;
    }
    if (scan.underReview) return 'scan under review by a reader';
  }

  const digital = evidence.digital;
  if (digital) {
    const visible = pct(digital.visiblePageRatio);
    if (visible > 0) return `in-app · ${visible}% of pages visible`;
    if (digital.chunkDwellSatisfied === false) return 'in-app · pages moved faster than they were read';
  }

  return null;
}
