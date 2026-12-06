import { signSessionToken, verifyPassword } from './auth';
import {
  issueRecoveryCode,
  normalizeIdentifier,
  passwordCandidates,
  resolveAccountId,
  resolveAccountIdByEmail,
  setPassword,
  verifyRecoveryCode,
} from './accounts';
import {
  checkAuthAttemptLimit,
  checkPasswordResetRateLimit,
  clearAuthAttemptLimit,
  ensureStoreHydrated,
  persistStoreNow,
  readServerStore,
} from './store';

/**
 * Native (Android/Windows) session exchange.
 *
 * Browsers get an httpOnly cookie and never see a token in a response body.
 * Native clients cannot use cookies comfortably and would rather hold a token in
 * the OS keystore, so they call these helpers through dedicated routes. The
 * verification rules, throttles and recovery semantics are the same functions
 * the web routes use — one account system, two transports.
 */

export interface NativeResult {
  status: number;
  body: Record<string, unknown>;
}

export async function nativeSignIn(input: {
  identifier?: string;
  password?: string;
}): Promise<NativeResult> {
  await ensureStoreHydrated();

  const identifier = normalizeIdentifier(input.identifier ?? '');
  const password = input.password ?? '';
  const rawIdentifier = (input.identifier ?? '').trim();

  if (!identifier || password.length === 0) {
    return {
      status: 400,
      body: { error: 'Enter your email or @username and your password.' },
    };
  }

  const limit = checkAuthAttemptLimit(identifier);
  if (!limit.allowed) {
    return {
      status: 429,
      body: {
        error: `Too many sign-in attempts. Try again in ${Math.ceil(
          limit.retryAfterSeconds / 60
        )} minute(s).`,
      },
    };
  }

  const store = readServerStore();
  const userId = resolveAccountId(store, identifier);
  const account = userId ? store.accountsById[userId] : undefined;

  if (!userId || !account) {
    return {
      status: 404,
      body: {
        error: `No Booklit account found for “${rawIdentifier}”.`,
        code: 'ACCOUNT_NOT_FOUND',
      },
    };
  }

  if (!account.passwordHash) {
    return {
      status: 409,
      body: {
        error: `@${account.user.username} signs in with Google. Use your recovery code to set a password here.`,
        code: 'USE_GOOGLE',
      },
    };
  }

  const matches = passwordCandidates(password).some((candidate) =>
    verifyPassword(candidate, account.passwordSalt, account.passwordHash)
  );
  if (!matches) {
    return {
      status: 401,
      body: {
        error: `Incorrect password for @${account.user.username}. Passwords are case-sensitive.`,
        code: 'WRONG_PASSWORD',
      },
    };
  }

  clearAuthAttemptLimit(identifier);

  // Every account leaves with a recovery code the first time it is used on a new
  // client, so a lost password is never a lost library.
  const recoveryCode = account.recoveryHash ? undefined : issueRecoveryCode(store, userId);
  await persistStoreNow(store);

  return {
    status: 200,
    body: {
      token: signSessionToken(userId),
      user: account.user,
      snapshot: store.usersData[userId] ?? null,
      recoveryCode,
    },
  };
}

export async function nativeRecover(input: {
  email?: string;
  code?: string;
  password?: string;
}): Promise<NativeResult> {
  await ensureStoreHydrated();

  const email = (input.email ?? '').trim().toLowerCase();
  const code = (input.code ?? '').trim();
  const password = input.password ?? '';

  if (!email || !code) {
    return {
      status: 400,
      body: { error: 'Enter the email on the account and your recovery code.' },
    };
  }
  if (password.length < 8) {
    return { status: 400, body: { error: 'Choose a new password with at least 8 characters.' } };
  }

  const limit = checkPasswordResetRateLimit(`native-code:${email}`);
  if (!limit.allowed) {
    return {
      status: 429,
      body: {
        error: `Too many recovery attempts. Try again in ${Math.ceil(
          limit.retryAfterSeconds / 60
        )} minute(s).`,
      },
    };
  }

  const store = readServerStore();
  const accountId = resolveAccountIdByEmail(store, email);
  const account = accountId ? store.accountsById[accountId] : undefined;

  if (!accountId || !account || !verifyRecoveryCode(account, code)) {
    return {
      status: 400,
      body: {
        error:
          'That email and recovery code do not match. Check the code you saved, or use an email reset link on the website.',
        code: 'RECOVERY_MISMATCH',
      },
    };
  }

  setPassword(store, accountId, password);
  account.recoveryHash = null;
  account.recoverySalt = null;
  account.recoveryIssuedAt = null;

  const persisted = await persistStoreNow(store);
  if (!persisted) {
    return {
      status: 503,
      body: {
        error: 'The new password could not be saved durably. Please try again shortly.',
        code: 'STORAGE_UNWRITABLE',
      },
    };
  }

  clearAuthAttemptLimit(email);
  clearAuthAttemptLimit(account.user.username);

  // The used code is dead the moment it works. Issue the replacement now so the
  // reader is never left without a rescue path.
  const recoveryCode = issueRecoveryCode(store, accountId);
  await persistStoreNow(store);

  return {
    status: 200,
    body: {
      token: signSessionToken(accountId),
      user: account.user,
      snapshot: store.usersData[accountId] ?? null,
      recoveryCode,
      recoveryUsed: true,
    },
  };
}
