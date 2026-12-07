import {
  NextRequest,
  NextResponse } from 'next/server'; import { getAuthenticatedUser } from '@/lib/server/auth'; import { readServerStore,
  ServerDataShape,
  ensureStoreHydrated,
  writeServerStore,
} from '@/lib/server/store';
import { computeAchievementBadges } from '@/lib/domain/badges';
import { scoreField } from '@/lib/domain/fuzzySearch';
import { computeReaderHonesty, normalizeTrustScore } from '@/lib/domain/trust';
import { Book, PublicReaderProfile, ReadingSession, UserProfile } from '@/lib/types';
import { settleExpiredDuels } from '@/lib/server/duelSettlement';
import { buildTaste, feedWeight, readerAffinity, ReaderCandidate } from '@/lib/domain/discovery';

function buildPublicProfile(
  store: ServerDataShape,
  targetUser: UserProfile,
  viewerUserId: string
): PublicReaderProfile | null {
  const bucket = store.usersData[targetUser.id];
  const latestProfile = bucket?.profile ?? targetUser;

  const myFollowing = store.followsByUserId[viewerUserId] ?? [];
  const isFollowing = myFollowing.includes(targetUser.id);
  const isSelf = targetUser.id === viewerUserId;
  const isTethered = isFollowing && (store.followsByUserId[targetUser.id] ?? []).includes(viewerUserId);

  if (latestProfile.profile_visibility === 'private' && !isSelf && !isFollowing) {
    return null;
  }

  const books = Object.values((bucket?.books ?? {}) as Record<string, Book>);
  const sessions = Object.values((bucket?.sessions ?? {}) as Record<string, ReadingSession>);
  const challenges = Object.values(store.challenges);
  const duels = Object.values(store.duels);

  const computed = computeAchievementBadges({
    userId: targetUser.id,
    streakCount: latestProfile.streak_count ?? 0,
    books,
    sessions,
    challenges,
    duels,
  });

  const activeBook = books.find((b) => b.status === 'reading') ?? null;
  const currentlyReading = activeBook
    ? {
        title: activeBook.title,
        author: activeBook.author,
        progressPct: Math.min(
          100,
          Math.round((activeBook.current_page / Math.max(1, activeBook.page_count)) * 100)
        ),
      }
    : null;

  let followersCount = 0;
  for (const list of Object.values(store.followsByUserId)) {
    if (list.includes(targetUser.id)) followersCount++;
  }
  const followingCount = (store.followsByUserId[targetUser.id] ?? []).length;

  // Sparks earned = sparks other readers dropped on this reader's verified activity.
  let sparkCount = 0;
  for (const event of store.activityFeed) {
    if (event.actorUserId !== targetUser.id) continue;
    sparkCount += (store.sparksByEventId[event.id] ?? []).length;
  }

  // One honesty number for the whole product: weighted by recency, dragged down
  // by flagged sessions, and charged 90 points per active strike.
  const honesty = computeReaderHonesty({
    sessions: sessions.map((s) => ({
      ...s,
      trust_score: normalizeTrustScore(s.trust_score, s.trust_scale),
      trust_scale: 1000,
    })),
    strikeCount: latestProfile.strike_count ?? 0,
  });
  const avgHonestRate = honesty.isFresh ? computed.avgTrustScore : honesty.score;

  return {
    userId: targetUser.id,
    username: latestProfile.username,
    displayName: latestProfile.display_name,
    bio: latestProfile.bio || '',
    joinedAt: latestProfile.created_at,
    rankTitle: computed.rankTitle,
    streakCount: latestProfile.streak_count ?? 0,
    verifiedMinutesTotal: computed.verifiedMinutesTotal,
    verifiedPagesTotal: computed.verifiedPagesTotal,
    verifiedSessionsCount: computed.verifiedSessionsCount,
    avgTrustScore: avgHonestRate,
    honesty: {
      score: avgHonestRate,
      base: honesty.base,
      strikePenalty: honesty.strikePenalty,
      sampleSize: honesty.sampleSize,
    },
    strikeCount: latestProfile.strike_count ?? 0,
    duelWins: computed.duelWins,
    duelLosses: computed.duelLosses,
    followersCount,
    followingCount,
    isFollowing,
    isTethered,
    sparkCount,
    currentlyReading,
    badges: computed.badges,
  };
}

/**
 * The feed, ordered by an algorithm fitted to Booklit rather than raw recency:
 * an event from a reader whose taste matches yours rides higher for longer, and
 * each item carries the reason it is here. Recency still dominates — a feed
 * whose order jumps around feels broken — but a 30-hour-old session from your
 * closest match can outrank a two-hour-old one from a stranger.
 */
function decorateFeed(store: ServerDataShape, viewerUserId: string) {
  const viewerBucket = store.usersData[viewerUserId];
  const viewer = store.accountsById[viewerUserId]?.user;
  const viewerTaste = buildTaste({
    profile: viewerBucket?.profile ?? viewer,
    books: Object.values((viewerBucket?.books ?? {}) as Record<string, Book>),
    sessions: Object.values((viewerBucket?.sessions ?? {}) as Record<string, ReadingSession>),
  });

  const tasteByUser = new Map<string, ReturnType<typeof buildTaste>>();
  const tasteOf = (userId: string) => {
    const cached = tasteByUser.get(userId);
    if (cached) return cached;
    const bucket = store.usersData[userId];
    const taste = buildTaste({
      profile: bucket?.profile ?? store.accountsById[userId]?.user,
      books: Object.values((bucket?.books ?? {}) as Record<string, Book>),
      sessions: Object.values((bucket?.sessions ?? {}) as Record<string, ReadingSession>),
    });
    tasteByUser.set(userId, taste);
    return taste;
  };

  return store.activityFeed
    .slice(0, 80)
    .map((event) => {
      const sparks = store.sparksByEventId[event.id] ?? [];
      let affinity = 0;
      let why: string | null = null;

      if (event.actorUserId !== viewerUserId) {
        const otherTaste = tasteOf(event.actorUserId);
        const candidate: ReaderCandidate = {
          userId: event.actorUserId,
          username: event.actorUsername,
          displayName: event.actorDisplayName,
          taste: otherTaste,
          isPrivate: false,
          isFollowing: (store.followsByUserId[viewerUserId] ?? []).includes(event.actorUserId),
          isTethered:
            (store.followsByUserId[viewerUserId] ?? []).includes(event.actorUserId) &&
            (store.followsByUserId[event.actorUserId] ?? []).includes(viewerUserId),
          verifiedMinutesTotal: 0,
          streakCount: 0,
          currentlyReading: [],
        };
        const match = readerAffinity(viewerTaste, candidate);
        affinity = match.score;
        why = match.sharedGenres.length
          ? `matches your ${match.sharedGenres[0].replace(/_/g, ' ')} taste`
          : null;
      }

      return {
        event,
        sparks,
        weight: feedWeight({ createdAt: event.createdAt, actorScore: affinity }),
        matchScore: affinity,
        why,
      };
    })
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 40)
    .map(({ event, sparks, why, matchScore }) => ({
      ...event,
      sparkCount: sparks.length,
      sparkedByMe: sparks.includes(viewerUserId),
      why,
      matchScore,
    }));
}

export async function GET(req: NextRequest) {
  await ensureStoreHydrated();
  const viewer = getAuthenticatedUser(req);
  if (!viewer) {
    return NextResponse.json({ error: 'Sign in required' }, { status: 401 });
  }

  const store = readServerStore();
  if (settleExpiredDuels(store)) {
    writeServerStore(store);
  }

  const usernameParam = req.nextUrl.searchParams.get('username');
  const userIdParam = req.nextUrl.searchParams.get('userId');
  const searchParam = (req.nextUrl.searchParams.get('q') ?? '').trim().toLowerCase();

  if (usernameParam || userIdParam) {
    const targetId = userIdParam
      ? userIdParam
      : store.accountIdByUsername[usernameParam!.replace(/^@/, '').toLowerCase()];
    const record = targetId ? store.accountsById[targetId] : undefined;
    if (!record) {
      return NextResponse.json({ error: 'Reader not found' }, { status: 404 });
    }
    const profile = buildPublicProfile(store, record.user, viewer.id);
    if (!profile) {
      return NextResponse.json({ error: 'This profile is private.' }, { status: 403 });
    }
    return NextResponse.json({ profile });
  }

  const allProfiles: PublicReaderProfile[] = [];
  for (const acc of Object.values(store.accountsById)) {
    const built = buildPublicProfile(store, acc.user, viewer.id);
    if (built) allProfiles.push(built);
  }

  const myProfile = allProfiles.find((p) => p.userId === viewer.id) ?? null;
  const others = allProfiles.filter((p) => p.userId !== viewer.id);

  // Reader discovery: fuzzy on @username and display name so partial or slightly
  // misspelled searches still find real people.
  const ranked = others
    .map((profile) => {
      if (!searchParam) {
        return {
          profile,
          score: profile.isFollowing ? 1.4 : 0,
        };
      }
      const handle = profile.username.replace(/^@/, '').toLowerCase();
      const score = Math.max(
        scoreField(handle, searchParam) * 1.06,
        scoreField(profile.displayName, searchParam),
        profile.rankTitle.toLowerCase().includes(searchParam) ? 0.5 : 0
      );
      return { profile, score };
    })
    .filter((entry) => (!searchParam ? true : entry.score >= 0.34))
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.profile.verifiedMinutesTotal - a.profile.verifiedMinutesTotal ||
        a.profile.username.localeCompare(b.profile.username)
    )
    .slice(0, 24)
    .map((entry) => entry.profile);

  return NextResponse.json({
    myProfile,
    readers: ranked,
    activityFeed: decorateFeed(store, viewer.id),
  });
}

export async function POST(req: NextRequest) {
  await ensureStoreHydrated();
  const viewer = getAuthenticatedUser(req);
  if (!viewer) {
    return NextResponse.json({ error: 'Sign in required' }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      action: 'toggle_tether' | 'toggle_follow' | 'toggle_spark';
      targetUserId?: string;
      eventId?: string;
    };

    const store = readServerStore();

    // ---- Sparks: Booklit's verified "like" on arena activity ----
    if (body.action === 'toggle_spark') {
      if (!body.eventId) {
        return NextResponse.json({ error: 'Missing activity event' }, { status: 400 });
      }
      const event = store.activityFeed.find((e) => e.id === body.eventId);
      if (!event) {
        return NextResponse.json({ error: 'Activity not found' }, { status: 404 });
      }

      const current = new Set(store.sparksByEventId[body.eventId] ?? []);

      // A spark is an endorsement, so it has to come from someone who has read
      // the thing being endorsed. Not "a user in good standing" — a reader of
      // this book, with a verified session on it. Nobody sparks themselves.
      if (!current.has(viewer.id)) {
        if (event.actorUserId === viewer.id) {
          return NextResponse.json(
            { error: 'You cannot spark your own reading. Another reader has to mean it.' },
            { status: 403 }
          );
        }
        const mySessions = Object.values(
          (store.usersData[viewer.id]?.sessions ?? {}) as Record<string, { book_id?: string; verified?: boolean }>
        );
        const bookId = (event as { bookId?: string | null }).bookId ?? null;
        const readIt = bookId
          ? mySessions.some((session) => session.book_id === bookId && session.verified)
          : mySessions.some((session) => session.verified);
        if (!readIt) {
          return NextResponse.json(
            {
              error: bookId
                ? 'Sparks come from readers of the same book. Log a verified session on it, then light this one.'
                : 'Sparks come from verified readers. Log a verified session first.',
            },
            { status: 403 }
          );
        }
      }

      let sparked: boolean;
      if (current.has(viewer.id)) {
        current.delete(viewer.id);
        sparked = false;
      } else {
        current.add(viewer.id);
        sparked = true;
      }
      if (current.size === 0) delete store.sparksByEventId[body.eventId];
      else store.sparksByEventId[body.eventId] = Array.from(current);

      writeServerStore(store);
      return NextResponse.json({ sparked, sparkCount: current.size });
    }

    // ---- Tether: mutual reader connection (follow = one-way, tether = two-way) ----
    if (body.action !== 'toggle_tether' && body.action !== 'toggle_follow') {
      return NextResponse.json({ error: 'Invalid social request' }, { status: 400 });
    }
    if (!body.targetUserId) {
      return NextResponse.json({ error: 'Missing reader' }, { status: 400 });
    }
    if (body.targetUserId === viewer.id) {
      return NextResponse.json({ error: 'You cannot tether yourself' }, { status: 400 });
    }
    if (!store.accountsById[body.targetUserId]) {
      return NextResponse.json({ error: 'Reader not found' }, { status: 404 });
    }

    const current = new Set(store.followsByUserId[viewer.id] ?? []);
    let following: boolean;
    if (current.has(body.targetUserId)) {
      current.delete(body.targetUserId);
      following = false;
    } else {
      current.add(body.targetUserId);
      following = true;
    }

    store.followsByUserId[viewer.id] = Array.from(current);
    const mutual =
      following && (store.followsByUserId[body.targetUserId] ?? []).includes(viewer.id);
    writeServerStore(store);

    return NextResponse.json({ following, tethered: mutual });
  } catch {
    return NextResponse.json({ error: 'Social update failed' }, { status: 500 });
  }
}
