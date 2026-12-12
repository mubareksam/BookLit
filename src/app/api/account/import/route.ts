import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/server/auth';
import { ensureStoreHydrated, readServerStore, writeServerStore } from '@/lib/server/store';
import {
  ARCHIVE_RESTORE_COLLECTIONS,
  readArchive,
  type ArchiveRestorePlan,
} from '@/lib/domain/archive';

export const dynamic = 'force-dynamic';

/**
 * POST /api/account/import
 *
 * The other half of `/api/account/export`: the archive a reader downloaded comes
 * back in. Restoring is a merge, not a swap — rows are keyed by id, so loading a
 * backup twice leaves one copy, and loading it into a fresh account brings the
 * shelf, the sessions with their evidence, the TBR, the notes and the pages that
 * were scanned.
 *
 * Two things the file may not decide: whose record it is, and what the account
 * is. Every row is stamped with the signed-in reader's id, and only the
 * preference fields in `ARCHIVE_PROFILE_KEYS` are taken from the profile block —
 * an archive cannot hand itself strikes, a streak, or an email address.
 */
export async function POST(req: NextRequest) {
  await ensureStoreHydrated();
  const authUser = getAuthenticatedUser(req);
  if (!authUser) {
    return NextResponse.json({ error: 'Sign in to restore an archive.' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: 'That file is not JSON. Restore the archive export, not a spreadsheet.' },
      { status: 400 }
    );
  }

  const read = readArchive(body);
  if (!read.ok) {
    return NextResponse.json({ error: read.error }, { status: 400 });
  }

  const store = readServerStore();
  const userId = authUser.id;
  const now = new Date().toISOString();
  const bucket = store.usersData[userId] ?? {
    profile: authUser,
    books: {},
    sessions: {},
    verificationEvents: {},
    tbr: {},
    dailyAggregates: {},
    notes: {},
    updatedAt: now,
  };
  store.usersData[userId] = bucket;

  const plan: ArchiveRestorePlan = read.plan;
  const restored: Record<string, number> = {};
  for (const key of ARCHIVE_RESTORE_COLLECTIONS) {
    const target = bucket[key] ?? {};
    for (const row of plan[key]) {
      target[row.id as string] = { ...row, user_id: userId };
    }
    bucket[key] = target;
    restored[key] = plan[key].length;
  }

  if (Object.keys(plan.scanIndex).length > 0) {
    const merged = bucket.scanIndex ?? {};
    for (const [bookId, pages] of Object.entries(plan.scanIndex)) {
      merged[bookId] = { ...(merged[bookId] ?? {}), ...pages };
    }
    bucket.scanIndex = merged;
    restored.scanPages = Object.values(plan.scanIndex).reduce(
      (sum, pages) => sum + Object.keys(pages).length,
      0
    );
  }

  const profileFields = Object.keys(plan.profile);
  if (profileFields.length > 0) {
    const profile = {
      ...authUser,
      ...(bucket.profile ?? {}),
      ...plan.profile,
      id: userId,
      email: authUser.email,
      username: authUser.username,
    };
    bucket.profile = profile;
    if (store.accountsById[userId]) {
      store.accountsById[userId].user = profile;
    }
    restored.profileFields = profileFields.length;
  }

  bucket.updatedAt = now;
  writeServerStore(store);

  return NextResponse.json({
    status: 'restored',
    restored,
    skipped: read.ignored,
    restoredAt: now,
  });
}
