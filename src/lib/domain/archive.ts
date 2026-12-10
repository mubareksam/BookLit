/**
 * The archive: everything the database holds about one reader, in a form they
 * can take away.
 *
 * A reading tracker that will not hand back its own record is asking to be
 * trusted with something it will not return. So the export is not a summary and
 * not a screenshot of the dashboard — it is the rows: every book, every session
 * with the evidence that proved it, every aggregate, every note, and the profile.
 *
 * Two shapes, one source:
 *   - JSON is the archive. It is what a reader would re-import, and what a
 *     moderator would read if a session were ever questioned.
 *   - CSV is the table, because a spreadsheet is how most people check their own
 *     year of reading.
 *
 * Pure functions over the stored bucket: no clock beyond the one passed in, no
 * I/O, so `scripts/verify-domain.ts` can pin the columns and the ordering.
 */

/** One stored row. Deliberately loose: the archive must not reshape what it exports. */
export type ArchiveRow = Record<string, unknown>;

export interface ArchiveBucket {
  profile?: unknown;
  books?: Record<string, unknown> | null;
  sessions?: Record<string, unknown> | null;
  verificationEvents?: Record<string, unknown> | null;
  tbr?: Record<string, unknown> | null;
  dailyAggregates?: Record<string, unknown> | null;
  notes?: Record<string, unknown> | null;
  /**
   * bookId → page → the words recovered when that page was scanned. Optional:
   * not every reader has scanned, and older buckets never wrote it.
   */
  scanIndex?: Record<string, Record<string, unknown>> | null;
}

export interface ArchiveAccount {
  id: string;
  username: string;
  displayName: string;
  email: string;
}

/** The columns of the sessions table, in the order a spreadsheet should read. */
export const ARCHIVE_SESSION_COLUMNS = [
  'session_id',
  'book_title',
  'author',
  'genres',
  'medium',
  'started_at_utc',
  'ended_at_utc',
  'start_page',
  'end_page',
  'pages_read',
  'actual_minutes',
  'predicted_minutes',
  'wpm_observed',
  'trust_score',
  'verified',
  'challenge_eligible',
  'verification_tier',
  'strike_issued',
  'cure_session_id',
] as const;

function rows(bucket: Record<string, unknown> | null | undefined): ArchiveRow[] {
  if (!bucket) return [];
  return Object.values(bucket).filter(
    (row): row is ArchiveRow => typeof row === 'object' && row !== null && !Array.isArray(row)
  );
}

function text(value: unknown, fallback = ''): string {
  if (value === null || value === undefined) return fallback;
  return String(value);
}

function number(value: unknown, fallback = 0): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function bool(value: unknown): boolean {
  return value === true;
}

function genresOf(book: ArchiveRow | undefined): string[] {
  const genre = book?.genre;
  if (Array.isArray(genre)) return genre.map((item) => text(item)).filter((item) => item.length > 0);
  if (typeof genre === 'string' && genre.length > 0) return [genre];
  return [];
}

/**
 * The archive as an object: metadata a reader can orient by, then the rows
 * themselves, untouched.
 */
export function buildArchive(
  account: ArchiveAccount,
  bucket: ArchiveBucket,
  exportedAt: string
): Record<string, unknown> {
  const books = rows(bucket.books);
  const sessions = rows(bucket.sessions);
  const verified = sessions.filter((session) => bool(session.verified));
  const minutes = verified.reduce((sum, session) => sum + number(session.actual_minutes), 0);

  return {
    app: 'Booklit',
    archiveVersion: 1,
    exportedAt,
    note:
      'This is your record as the database holds it. Sessions carry the evidence that ' +
      'proved them: scans, the possession answer, and the e-reader seal.',
    account: {
      id: account.id,
      username: account.username,
      displayName: account.displayName,
      email: account.email,
    },
    totals: {
      books: books.length,
      sessions: sessions.length,
      verifiedSessions: verified.length,
      verifiedMinutes: Math.round(minutes * 10) / 10,
      notes: rows(bucket.notes).length,
      tbr: rows(bucket.tbr).length,
      verificationEvents: rows(bucket.verificationEvents).length,
    },
    profile: bucket.profile ?? null,
    books,
    sessions,
    verificationEvents: rows(bucket.verificationEvents),
    tbr: rows(bucket.tbr),
    dailyAggregates: rows(bucket.dailyAggregates),
    notes: rows(bucket.notes),
    // The words read off pages the reader held up to the camera. Kept flat
    // because a page index is a lookup, not a list.
    scanIndex: bucket.scanIndex ?? {},
  };
}

function escapeCsv(value: unknown): string {
  const string = value === null || value === undefined ? '' : String(value);
  return /[",\n\r]/.test(string) ? `"${string.replace(/"/g, '""')}"` : string;
}

/**
 * The sessions as a spreadsheet: newest first, one row per session, with the
 * verdict columns beside the numbers they were computed from.
 */
export function buildArchiveCsv(bucket: ArchiveBucket): string {
  const booksById = new Map<string, ArchiveRow>();
  for (const book of rows(bucket.books)) {
    booksById.set(text(book.id), book);
  }

  const sessions = rows(bucket.sessions).sort((a, b) => {
    const left = Date.parse(text(a.started_at, '1970-01-01T00:00:00.000Z'));
    const right = Date.parse(text(b.started_at, '1970-01-01T00:00:00.000Z'));
    return right - left;
  });

  const lines: string[] = [ARCHIVE_SESSION_COLUMNS.join(',')];
  for (const session of sessions) {
    const book = booksById.get(text(session.book_id));
    const startPage = number(session.start_page);
    const endPage = number(session.end_page);
    lines.push(
      [
        text(session.id),
        text(book?.title),
        text(book?.author),
        genresOf(book).join('|'),
        text(session.medium),
        text(session.started_at),
        text(session.ended_at),
        startPage,
        endPage,
        Math.max(0, endPage - startPage),
        number(session.actual_minutes),
        number(session.predicted_minutes),
        number(session.wpm_observed),
        number(session.trust_score),
        bool(session.verified),
        bool(session.challenge_eligible),
        text(session.verification_tier),
        bool(session.strike_issued),
        text(session.cure_session_id),
      ]
        .map(escapeCsv)
        .join(',')
    );
  }
  return lines.join('\n');
}

/** `booklit-archive-2026-11-24.json` — a filename a person can sort by. */
export function archiveFileName(format: 'json' | 'csv', exportedAt: string): string {
  const day = exportedAt.slice(0, 10);
  return `booklit-archive-${day}.${format}`;
}
