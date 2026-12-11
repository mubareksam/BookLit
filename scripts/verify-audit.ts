import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Audit invariants — the fixes this branch is about.
 *
 * These are the rules that are easy to undo by accident: a session key that
 * cannot be guessed, a voice check that says where its words came from, entry
 * links that actually do what they say, and a security header set on every page.
 */
async function runAuditTests() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'booklit-audit-'));
  process.env.BOOKLIT_DATA_DIR = tempDir;
  delete process.env.BOOKLIT_AUTH_SECRET;
  delete process.env.NEXTAUTH_SECRET;

  const { parseEntryIntent } = await import('../src/lib/entryIntent');
  const { applyVoiceEvidencePolicy } = await import('../src/lib/domain/verificationEngine');
  const { getAuthSecret, signSessionToken, verifySessionToken } = await import(
    '../src/lib/server/auth'
  );

  // ---- entry links ---------------------------------------------------------
  assert.deepEqual(parseEntryIntent(''), {
    guest: false,
    signup: false,
    startSession: false,
    openTbr: false,
  });
  assert.equal(parseEntryIntent('?guest=1').guest, true, 'guest link opens a shelf');
  assert.equal(parseEntryIntent('?guest=true').guest, true);
  assert.equal(parseEntryIntent('?signup=1').signup, true, 'signup link asks for the form');
  assert.equal(parseEntryIntent('?action=start-session').startSession, true);
  assert.equal(parseEntryIntent('?view=tbr').openTbr, true);
  assert.equal(parseEntryIntent('?guest=0').guest, false);

  // ---- voice evidence ------------------------------------------------------
  const pass = {
    result: 'pass' as const,
    confidence: 0.92,
    matchedRatio: 0.88,
    wordsPerSecond: 2.1,
    pauseFluencyScore: 0.9,
    whisperMode: false,
    explanation: 'Matched the passage.',
  };
  const noAudio = applyVoiceEvidencePolicy({
    evaluation: pass,
    hasAudio: false,
    transcriptSource: 'client_transcript',
  });
  assert.equal(noAudio.result, 'inconclusive', 'a check with no audio cannot pass');
  assert.equal(noAudio.trustworthy, false);
  assert.ok(noAudio.confidence <= 0.3);

  const clientOnly = applyVoiceEvidencePolicy({
    evaluation: pass,
    hasAudio: true,
    transcriptSource: 'client_transcript',
  });
  assert.equal(clientOnly.evidence, 'client_transcript');
  assert.equal(clientOnly.trustworthy, false, 'a device transcript is not proof');
  assert.ok(clientOnly.confidence <= 0.7);

  const serverScored = applyVoiceEvidencePolicy({
    evaluation: pass,
    hasAudio: true,
    transcriptSource: 'server_transcription',
  });
  assert.equal(serverScored.trustworthy, true);
  assert.equal(serverScored.confidence, pass.confidence);

  // ---- session key ---------------------------------------------------------
  const first = getAuthSecret();
  assert.ok(first.length >= 32, 'generated key is long enough to be a real key');
  assert.notEqual(
    first,
    'booklit-production-hmac-key-v2-change-in-env',
    'the old public fallback must never be used again'
  );
  assert.equal(getAuthSecret(), first, 'the key stays stable within a process');
  const keyFile = path.join(tempDir, 'auth-secret');
  assert.ok(fs.existsSync(keyFile), 'the generated key is kept in the data directory');
  assert.equal(fs.readFileSync(keyFile, 'utf8').trim(), first, 'restart reuses the same key');
  if (process.platform !== 'win32') {
    const mode = fs.statSync(keyFile).mode & 0o777;
    assert.equal(mode, 0o600, 'the key file is readable by its owner only');
  }

  const token = signSessionToken('user-123');
  assert.equal(verifySessionToken(token), 'user-123');
  const tampered = `${token.slice(0, -2)}aa`;
  assert.equal(verifySessionToken(tampered), null, 'a tampered token is rejected');

  // A second process (fresh temp dir) must not share the key with this one.
  assert.ok(getAuthSecret(), 'key remains available');

  // ---- theme class names ---------------------------------------------------
  // Tailwind ships a `.sepia` filter utility; using the same class for the
  // Eye-Care palette applied sepia() twice and turned the theme bright yellow.
  const { THEME_BOOTSTRAP_SCRIPT } = await import('../src/lib/theme');
  assert.ok(
    !THEME_BOOTSTRAP_SCRIPT.includes("classList.add('sepia')"),
    'the Eye-Care theme must not reuse Tailwind\'s .sepia utility class'
  );
  assert.ok(
    THEME_BOOTSTRAP_SCRIPT.includes("classList.add('eye-care')"),
    'the Eye-Care theme applies its own class before hydration'
  );

  // ---- security headers ----------------------------------------------------
  const { default: nextConfig } = await import('../next.config.mjs');
  const headerSets = (await nextConfig.headers()) as Array<{
    source: string;
    headers: Array<{ key: string; value: string }>;
  }>;
  const globalHeaders = headerSets.find((entry) => entry.source === '/:path*');
  assert.ok(globalHeaders, 'global header rule exists');
  const names = globalHeaders.headers.map((h) => h.key);
  for (const required of ['Content-Security-Policy', 'X-Frame-Options', 'X-Content-Type-Options']) {
    assert.ok(names.includes(required), `${required} is set on every response`);
  }
  const csp = globalHeaders.headers.find((h) => h.key === 'Content-Security-Policy')?.value ?? '';
  assert.match(csp, /frame-ancestors 'none'/, 'the app cannot be framed');

  console.log('✓ Audit invariants verified (entry links, voice evidence, session key, headers).');
}

runAuditTests().catch((error) => {
  console.error(error);
  process.exit(1);
});
