import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Sign-in invariants: the account you just created must stay signable-in via
 * email, @username, Google, and a password-reset link — on any device.
 */
async function runAuthTests() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'booklit-auth-'));
  process.env.BOOKLIT_DATA_DIR = tempDir;

  const { readServerStore, STORE_SCHEMA_VERSION } = await import('../src/lib/server/store');
  const {
    createAccount,
    deriveUsername,
    findAccountIdByGoogleSubject,
    findPasswordReset,
    issuePasswordReset,
    linkGoogleAccount,
    normalizeIdentifier,
    resolveAccountId,
    uniqueUsername,
    consumePasswordReset,
    issueRecoveryCode,
    normalizePassword,
    passwordCandidates,
    verifyRecoveryCode,
  } = await import('../src/lib/server/accounts');
  const { createOAuthState, verifyOAuthState, sanitizeNext } = await import('../src/lib/server/google');

  const store = readServerStore();
  assert.equal(store.schemaVersion, STORE_SCHEMA_VERSION);

  // 1. Identifier normalisation
  assert.equal(normalizeIdentifier('  @Meron_R '), 'meron_r');
  assert.equal(normalizeIdentifier('Meron@Example.com'), 'meron@example.com');

  // 2. Account creation stores every index
  const a = createAccount(store, {
    email: 'Meron@Example.com',
    username: 'meron_r',
    displayName: 'Meron T',
    password: 'ReaderPass123!',
  });
  assert.equal(store.accountIdByEmail['meron@example.com'], a.userId);
  assert.equal(store.accountIdByUsername['meron_r'], a.userId);
  assert.equal(a.user.auth_provider, 'email_password');
  assert.equal(a.user.email, 'meron@example.com');

  // 3. Sign-in resolves email, username, @username and any casing
  for (const identifier of [
    'meron@example.com',
    'MERON@EXAMPLE.COM',
    'meron_r',
    '@meron_r',
    '  @Meron_R  ',
  ]) {
    assert.equal(resolveAccountId(store, identifier), a.userId, `should resolve ${identifier}`);
  }

  // 4. A missing index is repaired by scanning (never "account not found")
  delete store.accountIdByEmail['meron@example.com'];
  assert.equal(resolveAccountId(store, 'meron@example.com'), a.userId);
  assert.equal(store.accountIdByEmail['meron@example.com'], a.userId, 'index repaired in place');

  // 5. Google identities link to the same account without losing the password
  const beforeHash = store.accountsById[a.userId].passwordHash;
  linkGoogleAccount(store, a.userId, 'google-sub-123');
  assert.equal(findAccountIdByGoogleSubject(store, 'google-sub-123'), a.userId);
  assert.equal(store.accountsById[a.userId].passwordHash, beforeHash, 'password kept');
  assert.equal(store.accountIdByGoogleSub['google-sub-123'], a.userId);

  // 6. A brand-new Google reader gets a clean, unique handle
  const g = createAccount(store, {
    email: 'leul.tesfaye@gmail.com',
    displayName: 'Leul Tesfaye',
    googleSubject: 'google-sub-456',
    authProvider: 'google',
  });
  assert.equal(g.user.username, 'leul_tesfaye');
  assert.equal(g.user.auth_provider, 'google');
  assert.equal(findAccountIdByGoogleSubject(store, 'google-sub-456'), g.userId);
  assert.equal(
    store.accountsById[g.userId].passwordHash,
    '',
    'Google-only accounts have no password hash'
  );

  // 7. Handles never collide
  assert.notEqual(deriveUsername(store, 'leul.tesfaye@gmail.com'), 'leul_tesfaye');
  assert.equal(uniqueUsername(store, 'meron_r'), 'meron_r_2');

  // 8. Password-reset links are single-use
  const { token, expiresAt } = issuePasswordReset(store, a.userId);
  assert.ok(new Date(expiresAt).getTime() > Date.now());
  assert.ok(findPasswordReset(store, token));
  assert.equal(consumePasswordReset(store, token, 'BrandNew#999')?.accountId, a.userId);
  assert.equal(findPasswordReset(store, token), null, 'token cannot be replayed');
  assert.equal(consumePasswordReset(store, token, 'AnotherOne#111'), null);

  // 9. Expired / forged tokens are rejected
  const expired = issuePasswordReset(store, a.userId);
  const expiredKey = Object.keys(store.passwordResets).find(
    (k) => store.passwordResets[k].email === 'meron@example.com'
  );
  assert.ok(expiredKey);
  store.passwordResets[expiredKey].expiresAt = new Date(Date.now() - 1000).toISOString();
  assert.equal(findPasswordReset(store, expired.token), null);
  assert.equal(findPasswordReset(store, 'not-a-real-token-at-all'), null);

  // 10. OAuth state is signed, expiring and redirect-safe
  const state = createOAuthState('/challenges');
  assert.deepEqual(verifyOAuthState(state), { next: '/challenges' });
  assert.equal(verifyOAuthState(`${state}x`), null, 'tampered state rejected');
  assert.deepEqual(verifyOAuthState(createOAuthState('https://evil.example')), { next: '/' });
  assert.equal(sanitizeNext('//evil.example'), '/');

  // 13. Passwords are unicode-normalised, never trimmed, and a blank password
  //     can never match a stored hash (the "incorrect password" bug class).
  assert.equal(normalizePassword(' pass with spaces '), ' pass with spaces ');
  assert.equal(
    normalizePassword('Cafe\u0301#2026'),
    normalizePassword('Caf\u00e9#2026'),
    'NFC and decomposed spellings are the same password'
  );
  assert.ok(passwordCandidates('  ReaderPass123!  ').includes('ReaderPass123!'), 'legacy trimmed hash still works');
  assert.ok(passwordCandidates(' ReaderPass123!').includes(' ReaderPass123!'), 'the typed password is always tried first');
  assert.deepEqual(passwordCandidates('   '), [], 'whitespace never resolves to a password');

  // 14. Recovery codes: printed once, stored only as scrypt+salt, tolerant of
  //     handwriting (case, spacing, missing dashes, I/1, O/0, L/1).
  const recoveryCode = issueRecoveryCode(store, a.userId);
  assert.match(recoveryCode, /^BLIT(-[0-9A-HJKMNP-TV-Z]{5}){3}$/);
  assert.ok(!JSON.stringify(store).includes(recoveryCode), 'plaintext code must never be persisted');
  assert.equal(store.accountsById[a.userId]?.recoveryHash?.length, 128, '64-byte scrypt digest');
  assert.equal(verifyRecoveryCode(store.accountsById[a.userId], recoveryCode), true);
  assert.equal(
    verifyRecoveryCode(store.accountsById[a.userId], `  ${recoveryCode.toLowerCase().replace(/-/g, ' ')}  `),
    true,
    'lowercase, spaced and dashless spellings still work'
  );
  assert.equal(verifyRecoveryCode(store.accountsById[a.userId], 'BLIT-00000-00000-00000'), false);
  assert.equal(verifyRecoveryCode(store.accountsById[a.userId], 'BLIT'), false, 'too short to be compared');
  assert.equal(verifyRecoveryCode(undefined, recoveryCode), false, 'unknown account never matches');

  // 15. A fresh code replaces the old one, so a leaked code can be retired.
  const rotated = issueRecoveryCode(store, a.userId);
  assert.notEqual(rotated, recoveryCode);
  assert.equal(verifyRecoveryCode(store.accountsById[a.userId], recoveryCode), false, 'old code is dead');
  assert.equal(verifyRecoveryCode(store.accountsById[a.userId], rotated), true);

  // 16. The native session exchange returns a bearer token instead of a cookie,
  //     under the same rules — this is what the Android and Windows apps use.
  const { nativeSignIn, nativeRecover } = await import('../src/lib/server/nativeAuth');
  // The native routes hydrate from disk like a real server does, so the test
  // fixtures must be durable first.
  const { persistStoreNow } = await import('../src/lib/server/store');
  await persistStoreNow(store);

  const wrongPassword = await nativeSignIn({ identifier: 'meron@example.com', password: 'nope' });
  assert.equal(wrongPassword.status, 401);
  assert.equal(wrongPassword.body.code, 'WRONG_PASSWORD');
  assert.equal(wrongPassword.body.token, undefined, 'a failed sign-in must not mint a token');

  const googleOnly = await nativeSignIn({ identifier: 'leul.tesfaye@gmail.com', password: 'anything' });
  assert.equal(googleOnly.status, 409);
  assert.equal(googleOnly.body.code, 'USE_GOOGLE', 'Google accounts are told to recover, not rejected');

  const nativeSession = await nativeSignIn({ identifier: 'meron@example.com', password: 'BrandNew#999' });
  assert.equal(nativeSession.status, 200);
  assert.equal(typeof nativeSession.body.token, 'string');
  assert.ok((nativeSession.body.token as string).includes('.'), 'token is payload.signature');
  assert.equal(nativeSession.body.recoveryCode, undefined, 'an account that owns a code is not re-issued one');

  const nativeReset = await nativeRecover({
    email: 'meron@example.com',
    code: rotated,
    password: 'NativeReset#2026',
  });
  assert.equal(nativeReset.status, 200);
  assert.equal(typeof nativeReset.body.token, 'string');
  assert.match(nativeReset.body.recoveryCode as string, /^BLIT-/, 'the used code is replaced immediately');

  const replay = await nativeRecover({
    email: 'meron@example.com',
    code: rotated,
    password: 'Another#2026',
  });
  assert.equal(replay.status, 400, 'a consumed recovery code cannot be replayed');
  assert.equal(replay.body.code, 'RECOVERY_MISMATCH');

  const afterReset = await nativeSignIn({ identifier: '@meron_r', password: 'NativeReset#2026' });
  assert.equal(afterReset.status, 200, 'the new password signs in by @username too');

  // 17. No account can exist without an email to recover it.
  assert.throws(
    () => createAccount(store, { email: '', displayName: 'No Mail', password: 'ReaderPass123!' }),
    /email/i
  );
  assert.throws(
    () => createAccount(store, { email: 'not-an-email', displayName: 'Bad Mail', password: 'ReaderPass123!' }),
    /email/i
  );

  fs.rmSync(tempDir, { recursive: true, force: true });
  console.log(
    '✓ Sign-in invariants verified (email/@username lookup, Google linking, single-use resets, recovery codes).'
  );
}

runAuthTests().catch((err) => {
  console.error('✗ Auth verification failed:', err);
  process.exit(1);
});
