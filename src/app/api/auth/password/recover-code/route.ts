import { NextRequest, NextResponse } from 'next/server';
import { attachSessionCookie } from '@/lib/server/auth';
import {
  resolveAccountIdByEmail,
  setPassword,
  verifyRecoveryCode,
} from '@/lib/server/accounts';
import {
  checkPasswordResetRateLimit,
  clearAuthAttemptLimit,
  ensureStoreHydrated,
  persistStoreNow,
  readServerStore,
} from '@/lib/server/store';

export const dynamic = 'force-dynamic';

/**
 * Password reset with a saved recovery code — the path that works even when the
 * server has no email provider configured (or the reader has lost access to the
 * mailbox). Requires: email + the one-time code + a new password.
 */
export async function POST(req: NextRequest) {
  await ensureStoreHydrated();

  const body = (await req.json().catch(() => ({}))) as {
    email?: string;
    code?: string;
    password?: string;
  };
  const email = (body.email ?? '').trim().toLowerCase();
  const code = (body.code ?? '').trim();
  const password = body.password ?? '';

  if (!email || !code) {
    return NextResponse.json(
      { error: 'Enter the email on the account and your recovery code.' },
      { status: 400 }
    );
  }
  if (password.length < 8) {
    return NextResponse.json(
      { error: 'Choose a new password with at least 8 characters.' },
      { status: 400 }
    );
  }

  const limit = checkPasswordResetRateLimit(`code:${email}`);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: `Too many recovery attempts. Try again in ${Math.ceil(
          limit.retryAfterSeconds / 60
        )} minute(s).`,
      },
      { status: 429 }
    );
  }

  const store = readServerStore();
  const accountId = resolveAccountIdByEmail(store, email);
  const account = accountId ? store.accountsById[accountId] : undefined;

  // Same message for "no such account" and "wrong code" — no account probing.
  if (!account || !verifyRecoveryCode(account, code)) {
    return NextResponse.json(
      {
        error:
          'That email and recovery code do not match. Check the code you saved, or use an email reset link.',
        code: 'RECOVERY_MISMATCH',
      },
      { status: 400 }
    );
  }

  setPassword(store, accountId!, password);
  account!.recoveryHash = null;
  account!.recoverySalt = null;
  account!.recoveryIssuedAt = null;

  const persisted = await persistStoreNow(store);
  if (!persisted) {
    return NextResponse.json(
      {
        error: 'The new password could not be saved durably. Please try again shortly.',
        code: 'STORAGE_UNWRITABLE',
      },
      { status: 503 }
    );
  }

  clearAuthAttemptLimit(email);
  clearAuthAttemptLimit(account!.user.username);

  const res = NextResponse.json({
    user: account!.user,
    snapshot: store.usersData[accountId!] ?? null,
    recoveryUsed: true,
  });
  attachSessionCookie(res, accountId!);
  return res;
}
