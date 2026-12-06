/**
 * Discovery: the part of Booklit that answers "what should I read next, and who
 * is reading like me?"
 *
 * Everything here is pure and deterministic — same inputs, same order — because
 * a recommendation that shuffles every refresh feels like a slot machine, and
 * because the verification script asserts on real orderings.
 *
 * The model is deliberately small and explainable:
 *
 *   taste      a genre vector (weighted by how far each book got), a difficulty
 *              band, a reading pace, and whether the reader finishes short books
 *   affinity   cosine of two genre vectors, lifted by an existing tether and by
 *              a shared "currently reading" title
 *   book fit   genre affinity × difficulty proximity × length fit vs pace,
 *              with a novelty penalty for authors already on the shelf
 */

import { CATALOG_BOOKS, CatalogBookSeed } from './catalog';
import { BOOK_GENRES, Book, BookGenre, ReadingSession, UserProfile } from '../types';

export interface Taste {
  genres: Record<BookGenre, number>;
  /** Share of the vector mass that is not zero — how broad the reader is. */
  breadth: number;
  /** Weighted mean difficulty of the shelf, 1..5. */
  difficulty: number;
  /** Verified minutes per active day, last 28 days. */
  minutesPerDay: number;
  /** True when most finished books are short. */
  finishesShort: boolean;
  /** Finished book count, used only for wording and cold-start damping. */
  finishedCount: number;
  /** Sample size behind the vector, 0..1 — new readers get gentler claims. */
  confidence: number;
}

export interface ReaderCandidate {
  userId: string;
  username: string;
  displayName: string;
  taste: Taste;
  isPrivate: boolean;
  isFollowing: boolean;
  isTethered: boolean;
  verifiedMinutesTotal: number;
  streakCount: number;
  currentlyReading: string[];
  bio?: string;
}

export interface ReaderMatch extends ReaderCandidate {
  score: number;
  sharedGenres: BookGenre[];
  reasons: string[];
}

export interface BookMatch {
  seed: CatalogBookSeed;
  score: number;
  estimatedMinutes: number;
  reasons: string[];
}

const GENRE_WEIGHT: Record<Book['status'], number> = {
  finished: 3,
  reading: 2,
  tbr: 0.8,
  paused: 0.4,
};

function emptyVector(): Record<BookGenre, number> {
  return Object.fromEntries(BOOK_GENRES.map((g) => [g, 0])) as Record<BookGenre, number>;
}

function normalize(vector: Record<BookGenre, number>): void {
  const total = Object.values(vector).reduce((sum, value) => sum + value, 0);
  if (total <= 0) return;
  for (const genre of BOOK_GENRES) vector[genre] = vector[genre] / total;
}

function cosine(a: Record<BookGenre, number>, b: Record<BookGenre, number>): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (const genre of BOOK_GENRES) {
    dot += a[genre] * b[genre];
    na += a[genre] * a[genre];
    nb += b[genre] * b[genre];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

/**
 * Turn a shelf and its sessions into a taste. Books that were finished count
 * most, books still open count next, and a high rating nudges a genre up — a
 * four-star history book says more than an unrated one.
 */
export function buildTaste(input: {
  profile?: Partial<UserProfile> | null;
  books: Book[];
  sessions?: ReadingSession[];
  now?: Date;
}): Taste {
  const now = input.now ?? new Date();
  const vector = emptyVector();
  let difficultyMass = 0;
  let mass = 0;
  let finished = 0;
  let shortFinished = 0;

  for (const book of input.books) {
    const base = GENRE_WEIGHT[book.status] ?? 0.4;
    if (base <= 0) continue;
    const ratingLift =
      book.rating != null && book.rating > 3 ? 1 + (book.rating - 3) * 0.45 : 1;
    const weight = base * ratingLift;
    const genres = book.genre.length ? book.genre : (['general_nonfiction'] as BookGenre[]);
    for (const genre of genres) {
      vector[genre] += weight / genres.length;
    }
    difficultyMass += book.difficulty_band * weight;
    mass += weight;
    if (book.status === 'finished') {
      finished += 1;
      if (book.page_count > 0 && book.page_count <= 320) shortFinished += 1;
    }
  }

  // Stated preferences are a prior, not a verdict: enough real shelf data
  // outweighs them, an empty shelf is led by them.
  const preferred = input.profile?.preferred_genres ?? [];
  const priorStrength = finished === 0 ? 2.4 : 0.7;
  for (const genre of preferred) vector[genre] += priorStrength;

  normalize(vector);

  const sessions = input.sessions ?? [];
  const cutoff = now.getTime() - 28 * 86_400_000;
  const recent = sessions.filter(
    (s) => s.verified && !s.strike_issued && new Date(s.started_at).getTime() >= cutoff
  );
  const minutes = recent.reduce((sum, s) => sum + (s.actual_minutes ?? 0), 0);
  const activeDays = new Set(recent.map((s) => s.started_at.slice(0, 10))).size;
  const minutesPerDay = activeDays > 0 ? Math.round(minutes / Math.max(activeDays, 1)) : 0;

  const nonZero = BOOK_GENRES.filter((g) => vector[g] > 0).length;

  return {
    genres: vector,
    breadth: nonZero / BOOK_GENRES.length,
    difficulty: mass > 0 ? difficultyMass / mass : 3,
    minutesPerDay,
    finishesShort: finished > 0 ? shortFinished / finished >= 0.6 : false,
    finishedCount: finished,
    confidence: Math.min(1, (finished + Math.min(input.books.length, 6) * 0.5) / 8),
  };
}

/** A taste made from genre picks alone, for a guest or a brand-new account. */
export function tasteFromGenres(genres: BookGenre[]): Taste {
  const vector = emptyVector();
  for (const genre of genres) vector[genre] += 1;
  normalize(vector);
  const nonZero = BOOK_GENRES.filter((g) => vector[g] > 0).length;
  return {
    genres: vector,
    breadth: nonZero / BOOK_GENRES.length,
    difficulty: 3,
    minutesPerDay: 0,
    finishesShort: false,
    finishedCount: 0,
    confidence: 0,
  };
}

export function topGenres(taste: Taste, limit = 3): BookGenre[] {
  return [...BOOK_GENRES]
    .filter((g) => taste.genres[g] > 0)
    .sort((a, b) => taste.genres[b] - taste.genres[a] || a.localeCompare(b))
    .slice(0, limit);
}

export function genreLabel(genre: BookGenre): string {
  return genre.replace(/_/g, ' ');
}

/** One line the UI can print under a reader's name. */
export function describeTaste(taste: Taste): string {
  const top = topGenres(taste, 2).map(genreLabel);
  if (!top.length) return 'Just getting started';
  if (taste.confidence < 0.35) return `Leaning towards ${top.join(' and ')}`;
  const pace =
    taste.minutesPerDay >= 45
      ? 'a long-session reader'
      : taste.minutesPerDay >= 15
        ? 'a steady daily reader'
        : 'a short-sitting reader';
  return `${top.join(' · ')} — ${pace}`;
}

/**
 * Similarity between two readers, 0..100, with the why attached.
 *
 * Cosine alone punishes a reader with one obsession against a reader with five
 * interests, so the score mixes in shared top genres and a small bonus for the
 * existing relationship, which keeps a thiser from dropping out of your list.
 */
export function readerAffinity(
  viewer: Taste,
  other: ReaderCandidate
): { score: number; sharedGenres: BookGenre[]; reasons: string[] } {
  const shared = BOOK_GENRES.filter(
    (g) => viewer.genres[g] >= 0.06 && other.taste.genres[g] >= 0.06
  ).sort(
    (a, b) =>
      Math.min(viewer.genres[b], other.taste.genres[b]) -
        Math.min(viewer.genres[a], other.taste.genres[a]) || a.localeCompare(b)
  );

  const cosineScore = cosine(viewer.genres, other.taste.genres);
  const overlap = shared.slice(0, 3).length / 3;
  const paceGap = Math.abs((viewer.minutesPerDay || 25) - (other.taste.minutesPerDay || 25));
  const paceScore = Math.max(0, 1 - paceGap / 90);
  const difficultyScore = Math.max(0, 1 - Math.abs(viewer.difficulty - other.taste.difficulty) / 4);

  // Cold start: readers with no books are not similar to anyone yet.
  const confidence = 0.35 + 0.65 * Math.max(viewer.confidence, other.taste.confidence);

  let score =
    (0.62 * cosineScore + 0.16 * overlap + 0.12 * paceScore + 0.10 * difficultyScore) * 100;
  score *= confidence;
  if (other.isTethered) score += 6;
  if (other.isFollowing) score += 2;

  const reasons: string[] = [];
  if (shared.length >= 2) {
    reasons.push(`Both read ${genreLabel(shared[0])} and ${genreLabel(shared[1])}`);
  } else if (shared.length === 1) {
    reasons.push(`Shares your taste for ${genreLabel(shared[0])}`);
  }
  if (other.taste.minutesPerDay >= 20 && Math.abs(paceGap) <= 15) {
    reasons.push('Reads at your pace');
  }
  if (other.streakCount >= 5) {
    reasons.push(`${other.streakCount}-day streak going`);
  }
  if (other.currentlyReading.length) {
    reasons.push(`Reading “${other.currentlyReading[0]}”`);
  }
  if (other.isTethered) reasons.unshift('You two are thised');
  if (!reasons.length) reasons.push('New to Booklit — say hello');

  return {
    score: Math.max(0, Math.min(100, Math.round(score))),
    sharedGenres: shared.slice(0, 4),
    reasons: reasons.slice(0, 2),
  };
}

export function rankReaderMatches(
  viewer: Taste,
  candidates: ReaderCandidate[],
  limit = 8
): ReaderMatch[] {
  return candidates
    .map((candidate) => ({ ...candidate, ...readerAffinity(viewer, candidate) }))
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.verifiedMinutesTotal - a.verifiedMinutesTotal ||
        a.username.localeCompare(b.username)
    )
    .slice(0, limit);
}

/**
 * Book fit. Genre affinity is the spine; difficulty, length and pace decide
 * whether *this* reader can actually finish it, which is the whole point of a
 * habit app — suggestions that stall the streak are bad suggestions.
 */
export function rankBookMatches(
  taste: Taste,
  options: {
    seeds?: CatalogBookSeed[];
    ownedTitles?: string[];
    ownedAuthors?: string[];
    limit?: number;
    /** Force variety across authors so the list is not one writer's shelf. */
    perAuthor?: number;
  } = {}
): BookMatch[] {
  const seeds = options.seeds ?? CATALOG_BOOKS;
  const owned = new Set((options.ownedTitles ?? []).map((t) => t.toLowerCase().trim()));
  const ownedAuthors = new Set((options.ownedAuthors ?? []).map((a) => a.toLowerCase().trim()));
  const limit = options.limit ?? 8;
  const perAuthor = options.perAuthor ?? 1;
  const pace = taste.minutesPerDay || 25;

  const scored = seeds
    .filter((seed) => !owned.has(seed.title.toLowerCase().trim()))
    .map((seed) => {
      const genreScore = seed.genre.reduce((sum, genre) => sum + taste.genres[genre], 0);
      const genreMax = seed.genre.length || 1;
      const affinity = Math.min(1, (genreScore / genreMax) * 2.6);

      const difficultyScore = Math.max(
        0,
        1 - Math.abs(seed.difficulty_band - taste.difficulty) / 4
      );

      const minutes = Math.round((seed.word_count_estimate || seed.page_count * 275) / 238);
      const weeks = minutes / Math.max(1, pace * 5);
      const lengthScore = taste.finishesShort
        ? Math.max(0, 1 - Math.max(0, seed.page_count - 360) / 360)
        : Math.min(1, 0.55 + Math.min(seed.page_count, 700) / 1400);

      const novelty = ownedAuthors.has(seed.author.toLowerCase().trim()) ? 0.82 : 1;

      const score =
        (affinity * 0.56 + difficultyScore * 0.24 + lengthScore * 0.20) * 100 * novelty;

      const reasons: string[] = [];
      const matched = topGenres(
        {
          ...taste,
          genres: Object.fromEntries(
            BOOK_GENRES.map((g) => [g, seed.genre.includes(g) ? taste.genres[g] : 0])
          ) as Record<BookGenre, number>,
        },
        1
      );
      if (matched.length) reasons.push(`Fits your ${genreLabel(matched[0])} shelf`);
      if (taste.confidence < 0.4) reasons.push('A gentle place to start');
      if (weeks <= 2 && taste.minutesPerDay > 0) reasons.push('Finishable in about two weeks');
      else if (seed.page_count <= 300) reasons.push('Short enough to keep the streak alive');
      if (seed.difficulty_band > Math.round(taste.difficulty) + 0.5) reasons.push('A step up');
      if (!reasons.length) reasons.push('Well matched to your reading');

      return { seed, score, estimatedMinutes: minutes, reasons: reasons.slice(0, 2) };
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.seed.title.localeCompare(b.seed.title)
    );

  const chosen: BookMatch[] = [];
  const authorCount = new Map<string, number>();
  for (const entry of scored) {
    const author = entry.seed.author.toLowerCase().trim();
    const used = authorCount.get(author) ?? 0;
    if (used >= perAuthor) continue;
    authorCount.set(author, used + 1);
    chosen.push(entry);
    if (chosen.length >= limit) break;
  }

  return chosen.map((entry) => ({ ...entry, score: Math.round(entry.score) }));
}

/**
 * Feed ordering. Recency still leads — a feed that is not chronological is
 * confusing — but readers you match with get a lift, and their events carry a
 * one-line reason so the feed never feels like an arbitrary list.
 */
export function feedWeight(input: {
  createdAt: string;
  actorScore: number;
  now?: Date;
}): number {
  const now = input.now ?? new Date();
  const hours = Math.max(
    0,
    (now.getTime() - new Date(input.createdAt).getTime()) / 3_600_000
  );
  // Half-life of 36 hours, plus up to 10 points of affinity lift.
  const recency = Math.pow(0.5, hours / 36);
  return recency * 100 + input.actorScore * 0.1;
}
