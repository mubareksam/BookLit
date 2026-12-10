/**
 * The habit engine, without the usual habit-engine lies.
 *
 * Two things grow here and neither is a number in a box:
 *
 *   · **The shelf.** A streak is not a row of tally marks (Booklit does not use
 *     them) and not a flame emoji. It is a shelf that gains a book for every day
 *     you actually read, and a second shelf when the first is full.
 *   · **The Journey.** Six levels with bookish names, moved only by *verified*
 *     sessions and finished books. Unverified logging never advances either one.
 *
 * A finished book counts as five verified sessions: breadth matters, and so does
 * depth, but a reader who finishes long books should not be punished for reading
 * few of them.
 *
 * These numbers are the contract. `native/android/.../data/Journey.kt` repeats
 * them, and `scripts/verify-native-apps.ts` fails the build if the two ever
 * disagree — a phone and a browser must not award different titles.
 */

export type JourneyLevelId =
  | 'first_chapter'
  | 'dog_eared'
  | 'marginalia'
  | 'well_read'
  | 'spine_cracker'
  | 'grand_librarian';

export interface JourneyLevel {
  id: JourneyLevelId;
  label: string;
  /** Verified-session points needed to hold this title. */
  points: number;
  /** What it takes, in a sentence a reader can act on. */
  blurb: string;
}

/** One verified session is one point; one finished book is five. */
export const SESSION_POINT = 1;
export const FINISHED_BOOK_POINT = 5;

export const JOURNEY_LEVELS: JourneyLevel[] = [
  {
    id: 'first_chapter',
    label: 'First Chapter',
    points: 0,
    blurb: 'Everyone starts at the first page.',
  },
  {
    id: 'dog_eared',
    label: 'Dog-eared',
    points: 8,
    blurb: 'Eight verified sessions, or a couple of books closed.',
  },
  {
    id: 'marginalia',
    label: 'Marginalia',
    points: 30,
    blurb: 'You have started writing back to what you read.',
  },
  {
    id: 'well_read',
    label: 'Well-Read',
    points: 90,
    blurb: 'A shelf that says you mean it.',
  },
  {
    id: 'spine_cracker',
    label: 'Spine-Cracker',
    points: 220,
    blurb: 'Books open flat around you.',
  },
  {
    id: 'grand_librarian',
    label: 'Grand Librarian',
    points: 500,
    blurb: 'The room knows your footsteps.',
  },
];

/** How many spines fit on one shelf before the next one is built. */
export const SHELF_CAPACITY = 12;
/** How many shelves the visual draws; beyond this it counts quietly. */
export const SHELF_ROWS = 3;

export interface JourneyState {
  level: JourneyLevel;
  /** The title after this one, or null at the top. */
  next: JourneyLevel | null;
  points: number;
  /** 0–1 progress toward the next title. */
  progress: number;
  /** Points still needed, for a sentence rather than a percentage. */
  toNext: number;
}

export function journeyPoints(input: {
  verifiedSessions: number;
  booksFinished: number;
}): number {
  const sessions = Math.max(0, Math.floor(input.verifiedSessions));
  const finished = Math.max(0, Math.floor(input.booksFinished));
  return sessions * SESSION_POINT + finished * FINISHED_BOOK_POINT;
}

export function journeyFor(input: {
  verifiedSessions: number;
  booksFinished: number;
}): JourneyState {
  const points = journeyPoints(input);
  let index = 0;
  for (let i = 0; i < JOURNEY_LEVELS.length; i += 1) {
    if (points >= JOURNEY_LEVELS[i].points) index = i;
  }
  const level = JOURNEY_LEVELS[index];
  const next = JOURNEY_LEVELS[index + 1] ?? null;
  if (!next) {
    return { level, next: null, points, progress: 1, toNext: 0 };
  }
  const span = next.points - level.points;
  const done = points - level.points;
  return {
    level,
    next,
    points,
    progress: Math.min(1, Math.max(0, done / Math.max(1, span))),
    toNext: Math.max(0, next.points - points),
  };
}

export interface ShelfBook {
  /** Deterministic, so the same streak looks the same on every client. */
  width: number;
  height: number;
  lean: number;
  filled: boolean;
}

export interface StreakShelves {
  rows: ShelfBook[][];
  /** Days that do not fit on the drawn shelves. */
  uncounted: number;
  days: number;
}

/**
 * A streak, drawn as a shelf.
 *
 * Every item is derived from its index, never randomised: the twelve books that
 * represent a twelve-day streak have to look identical on the phone, the desktop
 * and the browser, or the visual is decoration rather than a record.
 */
export function streakShelves(streakDays: number): StreakShelves {
  const days = Math.max(0, Math.floor(streakDays));
  const shown = Math.min(days, SHELF_CAPACITY * SHELF_ROWS);
  const shelves: ShelfBook[][] = [];

  for (let row = 0; row < SHELF_ROWS; row += 1) {
    const books: ShelfBook[] = [];
    for (let column = 0; column < SHELF_CAPACITY; column += 1) {
      const index = row * SHELF_CAPACITY + column;
      books.push({
        width: 12 + ((index * 7) % 9),
        height: 62 + ((index * 13) % 26),
        lean: -2 + ((index * 5) % 5),
        filled: index < shown,
      });
    }
    shelves.push(books);
  }

  // Only draw shelves that are in use, plus one empty one to grow into.
  const usedRows = Math.min(SHELF_ROWS, Math.max(1, Math.ceil(shown / SHELF_CAPACITY) + 1));
  return {
    rows: shelves.slice(0, usedRows),
    uncounted: Math.max(0, days - shown),
    days,
  };
}
