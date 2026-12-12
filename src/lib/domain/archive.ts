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

/** A scan as the archive carries it: the words, the page, and when they were seen. */
export interface ArchiveScanTranscript {
  page: number;
  text: string;
  captured_at: string;
  confidence: number;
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

/**
 * Reading the archive back in.
 *
 * Downloading a record and never being able to load it again is a backup that
 * isn't one. So the same file the export writes is the file the restore reads,
 * and the same pure judgement guards it: the version has to be one this app
 * understands, the account block is not believed, and a row that has no id is
 * dropped rather than stored under a guess.
 *
 * Everything returned here is still the archive's own rows, untouched, so the
 * route can key them by id and stamp the signed-in reader on them. What the
 * archive may *not* set is decided in one place: `ARCHIVE_PROFILE_KEYS`.
 */
export interface ArchiveRestorePlan {
  books: ArchiveRow[];
  sessions: ArchiveRow[];
  verificationEvents: ArchiveRow[];
  tbr: ArchiveRow[];
  dailyAggregates: ArchiveRow[];
  notes: ArchiveRow[];
  scanIndex: Record<string, Record<string, ArchiveScanTranscript>>;
  profile: ArchiveRow;
}

export type ArchiveRestoreResult =
  | { ok: true; plan: ArchiveRestorePlan; ignored: number }
  | { ok: false; error: string };

/**
 * The profile fields a restore may bring back: preferences and presentation,
 * never identity. Email, username and id belong to the account the reader is
 * signed in as, and strikes and streaks are earned, not uploaded.
 */
export const ARCHIVE_PROFILE_KEYS = [
  'display_name',
  'bio',
  'profile_visibility',
  'timezone',
  'reading_goal_type',
  'reading_goal_target',
  'preferred_genres',
  'settings_json',
] as const;

/** The collections a restore writes, in the order the archive carries them. */
export const ARCHIVE_RESTORE_COLLECTIONS = [
  'books',
  'sessions',
  'verificationEvents',
  'tbr',
  'dailyAggregates',
  'notes',
] as const;

/** A cap so a stray huge file is refused before it reaches the store. */
export const ARCHIVE_RESTORE_MAX_ROWS = 50_000;

function isRow(value: unknown): value is ArchiveRow {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function restoreProfile(value: unknown): ArchiveRow {
  if (!isRow(value)) return {};
  const picked: ArchiveRow = {};
  for (const key of ARCHIVE_PROFILE_KEYS) {
    if (!(key in value)) continue;
    const next = value[key];
    if (key === 'reading_goal_target') {
      const target = number(next, NaN);
      if (Number.isFinite(target) && target > 0) picked[key] = Math.round(target);
    } else if (key === 'preferred_genres') {
      if (Array.isArray(next)) {
        const genres = next.filter((item): item is string => typeof item === 'string' && item.length > 0);
        if (genres.length > 0) picked[key] = genres;
      }
    } else if (key === 'profile_visibility') {
      if (next === 'public' || next === 'private') picked[key] = next;
    } else if (key === 'settings_json') {
      if (isRow(next)) picked[key] = next;
    } else if (typeof next === 'string') {
      picked[key] = next;
    }
  }
  return picked;
}

/**
 * Scanned page text, read back only when it is complete. A transcript without a
 * page number or a capture time cannot answer a possession challenge, so a
 * half-written one is dropped rather than stored as though it proved something.
 */
function restoreScanIndex(value: unknown): Record<string, Record<string, ArchiveScanTranscript>> {
  if (!isRow(value)) return {};
  const index: Record<string, Record<string, ArchiveScanTranscript>> = {};
  for (const [bookId, pages] of Object.entries(value)) {
    if (!bookId || !isRow(pages)) continue;
    const kept: Record<string, ArchiveScanTranscript> = {};
    for (const [page, transcript] of Object.entries(pages)) {
      if (!isRow(transcript)) continue;
      const pageNumber = number(transcript.page, NaN);
      if (!Number.isFinite(pageNumber) || pageNumber <= 0) continue;
      if (typeof transcript.text !== 'string' || transcript.text.length === 0) continue;
      if (typeof transcript.captured_at !== 'string') continue;
      const confidence = number(transcript.confidence, NaN);
      if (!Number.isFinite(confidence)) continue;
      kept[page] = {
        page: Math.round(pageNumber),
        text: transcript.text,
        captured_at: transcript.captured_at,
        confidence,
      };
    }
    if (Object.keys(kept).length > 0) index[bookId] = kept;
  }
  return index;
}

export function readArchive(input: unknown): ArchiveRestoreResult {
  if (!isRow(input)) {
    return {
      ok: false,
      error: 'That file is not a Booklit archive: expected the JSON export, not a spreadsheet.',
    };
  }

  const version = number(input.archiveVersion, NaN);
  if (!Number.isFinite(version)) {
    return {
      ok: false,
      error: 'That file has no archiveVersion, so it is not a Booklit archive.',
    };
  }
  if (version > 1) {
    return {
      ok: false,
      error: `That archive was written by a newer Booklit (version ${version}). Update this app and try again.`,
    };
  }
  if (version < 1) {
    return { ok: false, error: `Archive version ${version} is not one this app can read.` };
  }

  const plan: ArchiveRestorePlan = {
    books: [],
    sessions: [],
    verificationEvents: [],
    tbr: [],
    dailyAggregates: [],
    notes: [],
    scanIndex: restoreScanIndex(input.scanIndex),
    profile: restoreProfile(input.profile),
  };

  let ignored = 0;
  let kept = 0;
  for (const key of ARCHIVE_RESTORE_COLLECTIONS) {
    const list = input[key];
    if (list === undefined || list === null) continue;
    if (!Array.isArray(list)) {
      return { ok: false, error: `The ${key} block is not a list, so this archive is damaged.` };
    }
    for (const row of list) {
      if (!isRow(row) || typeof row.id !== 'string' || row.id.trim().length === 0) {
        ignored += 1;
        continue;
      }
      kept += 1;
      if (kept > ARCHIVE_RESTORE_MAX_ROWS) {
        return {
          ok: false,
          error: `That archive holds more than ${ARCHIVE_RESTORE_MAX_ROWS.toLocaleString()} rows. Restore it in parts.`,
        };
      }
      plan[key].push(row);
    }
  }

  return { ok: true, plan, ignored };
}

/** `booklit-archive-2026-11-24.json` — a filename a person can sort by. */
export function archiveFileName(format: 'json' | 'csv', exportedAt: string): string {
  const day = exportedAt.slice(0, 10);
  return `booklit-archive-${day}.${format}`;
}
