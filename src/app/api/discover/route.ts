import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/server/auth';
import { ensureStoreHydrated, readServerStore, ServerDataShape } from '@/lib/server/store';
import {
  ReaderCandidate,
  buildTaste,
  describeTaste,
  rankBookMatches,
  rankReaderMatches,
  tasteFromGenres,
  topGenres,
} from '@/lib/domain/discovery';
import { Book, ReadingSession } from '@/lib/types';

export const dynamic = 'force-dynamic';

function shelfOf(store: ServerDataShape, userId: string) {
  const bucket = store.usersData[userId];
  return {
    books: Object.values((bucket?.books ?? {}) as Record<string, Book>),
    sessions: Object.values((bucket?.sessions ?? {}) as Record<string, ReadingSession>),
  };
}

export async function GET(req: NextRequest) {
  await ensureStoreHydrated();

  const store = readServerStore();
  const viewer = getAuthenticatedUser(req);

  const genreParam = (req.nextUrl.searchParams.get('genres') ?? '')
    .split(',')
    .map((g) => g.trim())
    .filter(Boolean);

  let taste;
  let ownedTitles: string[] = [];
  let ownedAuthors: string[] = [];

  if (viewer) {
    const { books, sessions } = shelfOf(store, viewer.id);
    const profile = store.usersData[viewer.id]?.profile ?? viewer;
    taste = buildTaste({ profile, books, sessions });
    ownedTitles = books.map((b) => b.title);
    ownedAuthors = books.map((b) => b.author);
  } else if (genreParam.length) {
    // Guests get suggestions from the genres they pick on the welcome card.
    taste = tasteFromGenres(genreParam as never);
    const localTitles = (req.nextUrl.searchParams.get('owned') ?? '')
      .split('|')
      .map((t) => t.trim())
      .filter(Boolean);
    ownedTitles = localTitles;
  } else {
    return NextResponse.json(
      { error: 'Pick a few genres, or sign in for a personal shelf.' },
      { status: 400 }
    );
  }

  const matchCount = Math.min(
    12,
    Math.max(1, Number(req.nextUrl.searchParams.get('limit') ?? 6))
  );

  const books = rankBookMatches(taste, {
    ownedTitles,
    ownedAuthors,
    limit: matchCount,
    perAuthor: 1,
  });

  let readers: ReturnType<typeof rankReaderMatches> = [];
  if (viewer) {
    const following = new Set(store.followsByUserId[viewer.id] ?? []);
    const candidates: ReaderCandidate[] = [];

    for (const account of Object.values(store.accountsById)) {
      if (account.user.id === viewer.id) continue;
      const bucket = store.usersData[account.user.id];
      const profile = bucket?.profile ?? account.user;
      const { books: theirBooks, sessions: theirSessions } = shelfOf(store, account.user.id);
      const isFollowing = following.has(account.user.id);
      const isTethered =
        isFollowing && (store.followsByUserId[account.user.id] ?? []).includes(viewer.id);

      // A private reader only surfaces for someone they already accepted.
      if (profile.profile_visibility === 'private' && !isFollowing) continue;

      candidates.push({
        userId: account.user.id,
        username: `@${account.user.username}`,
        displayName: profile.display_name || account.user.username,
        taste: buildTaste({ profile, books: theirBooks, sessions: theirSessions }),
        isPrivate: profile.profile_visibility === 'private',
        isFollowing,
        isTethered,
        verifiedMinutesTotal: theirSessions
          .filter((s) => s.verified && !s.strike_issued)
          .reduce((sum, s) => sum + (s.actual_minutes ?? 0), 0),
        streakCount: profile.streak_count ?? 0,
        currentlyReading: theirBooks.filter((b) => b.status === 'reading').map((b) => b.title),
        bio: profile.bio,
      });
    }

    readers = rankReaderMatches(taste, candidates, matchCount);
  }

  return NextResponse.json({
    taste: {
      topGenres: topGenres(taste, 3),
      summary: describeTaste(taste),
      confidence: Math.round(taste.confidence * 100) / 100,
      minutesPerDay: taste.minutesPerDay,
      finishedCount: taste.finishedCount,
    },
    readers,
    books,
    generatedAt: new Date().toISOString(),
  });
}
