import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/server/auth';
import { ensureStoreHydrated, readServerStore, writeServerStore } from '@/lib/server/store';
import type { ScanReviewItem } from '@/lib/types';

export const dynamic = 'force-dynamic';

/**
 * The human review queue, deliberately small.
 *
 * Only scans that were *ambiguous* arrive here — a scan that clearly passed or
 * clearly failed never needs a person. A reader can always see the state of their
 * own queued scans (so "under review" is not a black hole); a reviewer with the
 * `BOOKLIT_REVIEW_KEY` can list the queue and resolve items.
 *
 * The key is read from the environment; if it is not configured, the moderator
 * endpoints answer 503 rather than pretending to exist.
 */

function reviewKey(): string | null {
  const key = (process.env.BOOKLIT_REVIEW_KEY ?? '').trim();
  return key.length >= 12 ? key : null;
}

function isModerator(req: NextRequest): boolean {
  const key = reviewKey();
  if (!key) return false;
  const given = req.headers.get('x-booklit-review-key') ?? req.nextUrl.searchParams.get('key') ?? '';
  return given.length === key.length && given === key;
}

export async function GET(req: NextRequest) {
  await ensureStoreHydrated();
  const store = readServerStore();
  const all = Object.values(store.scanReviews ?? {}) as ScanReviewItem[];

  if (isModerator(req)) {
    const status = req.nextUrl.searchParams.get('status') ?? 'pending';
    const items = all
      .filter((item) => (status === 'all' ? true : item.status === status))
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .slice(0, 100);
    return NextResponse.json({ moderator: true, count: items.length, items });
  }

  const viewer = getAuthenticatedUser(req);
  if (!viewer) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  const mine = all
    .filter((item) => item.user_id === viewer.id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 25);
  return NextResponse.json({
    moderator: false,
    pending: mine.filter((item) => item.status === 'pending').length,
    items: mine,
    queueConfigured: reviewKey() !== null,
  });
}

export async function POST(req: NextRequest) {
  await ensureStoreHydrated();
  if (!reviewKey()) {
    return NextResponse.json(
      { error: 'No review key is configured on this server.', code: 'NO_REVIEW_KEY' },
      { status: 503 }
    );
  }
  if (!isModerator(req)) {
    return NextResponse.json({ error: 'Reviewer key required.' }, { status: 403 });
  }

  let body: { id?: string; status?: string; note?: string };
  try {
    body = (await req.json()) as { id?: string; status?: string; note?: string };
  } catch {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 });
  }

  const id = String(body.id ?? '');
  const status = body.status === 'accepted' || body.status === 'rejected' ? body.status : null;
  const store = readServerStore();
  const item = (store.scanReviews ?? {})[id];
  if (!item) return NextResponse.json({ error: 'Review not found.' }, { status: 404 });
  if (!status) {
    return NextResponse.json({ error: "status must be 'accepted' or 'rejected'." }, { status: 400 });
  }

  const updated: ScanReviewItem = {
    ...item,
    status,
    resolved_at: new Date().toISOString(),
    resolution_note: typeof body.note === 'string' ? body.note.slice(0, 400) : null,
  };
  store.scanReviews = { ...store.scanReviews, [id]: updated };
  writeServerStore(store);

  return NextResponse.json({ ok: true, item: updated });
}
