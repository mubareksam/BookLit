import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/server/auth';
import { issueRecoveryCode } from '@/lib/server/accounts';
import { ensureStoreHydrated, persistStoreNow, readServerStore } from '@/lib/server/store';

export const dynamic = 'force-dynamic';

/** Mints a fresh recovery code for the signed-in reader (shown once). */
export async function POST(req: NextRequest) {
  await ensureStoreHydrated();
  const user = getAuthenticatedUser(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const store = readServerStore();
  if (!store.accountsById[user.id]) {
    return NextResponse.json({ error: 'Account not found' }, { status: 404 });
  }

  const code = issueRecoveryCode(store, user.id);
  const persisted = await persistStoreNow(store);
  if (!persisted) {
    return NextResponse.json(
      { error: 'Could not save the recovery code durably. Try again shortly.' },
      { status: 503 }
    );
  }

  return NextResponse.json({ recoveryCode: code });
}
